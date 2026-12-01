importScripts('scheduler.js');
const defaults={contactSchema:2,contacts:[],roster:null,manualContacts:[],hiddenContacts:[],message:'晚上好呀 🔥',time:'20:00',enabled:false,tabId:null,logs:[],attempts:{}};
let chain=Promise.resolve();const serial=fn=>{const result=chain.then(fn);chain=result.catch(()=>{});return result;};
async function load(){const{state:saved}=await chrome.storage.local.get('state');const state={...structuredClone(defaults),...saved};let changed=false;if(saved&&saved.contactSchema!==2){state.contactSelectionBackup=saved.contacts||[];state.contacts=[];state.enabled=false;state.contactSchema=2;log(state,'版本更新','需重选好友','已修正重复昵称解析；旧选择已备份，定时已暂停，请重新读取、勾选并保存');changed=true;}if(!Array.isArray(state.roster)){state.roster=[...new Map([...state.contacts,...state.manualContacts].map(c=>[c.key,c])).values()];changed=true;}if(changed)await save(state);return state;}
async function save(state){await chrome.storage.local.set({state});}
function log(state,name,status,detail){state.logs.unshift({at:new Date().toISOString(),name,status,detail});state.logs=state.logs.slice(0,300);}
async function targets(){return(await chrome.tabs.query({url:'https://www.douyin.com/*'})).map(t=>({id:t.id,title:t.title,url:t.url,discarded:t.discarded}));}
async function tabFor(state){const list=await targets();const tab=list.find(t=>t.id===state.tabId)||(list.length===1?list[0]:null);if(!tab)throw new Error('请选择要使用的抖音标签页；浏览器重启后可能需要重新连接');if(tab.discarded)throw new Error('抖音标签页已被浏览器休眠，请手动刷新后重试');return tab;}
async function request(tabId,action,args={}){
 const message={source:'spark-helper',action,...args};
 try{const pong=await chrome.tabs.sendMessage(tabId,{source:'spark-helper',action:'ping'});if(!pong?.ok)throw new Error();}
 catch{await chrome.scripting.executeScript({target:{tabId},files:['adapter.js','content.js']});}
 const result=await chrome.tabs.sendMessage(tabId,message);if(!result?.ok)throw new Error(result?.error||'网页未响应，请刷新抖音页');return result.data;
}
async function run(dry){
 const state=await load();if(!state.contacts.length)throw new Error('请先读取并勾选好友，再保存');const tab=await tabFor(state);
 for(const contact of state.contacts){const key=SparkSchedule.day()+':'+contact.key,alias=SparkSchedule.day()+':name:'+contact.name;
   if(!dry&&(state.attempts[key]||state.attempts[alias])){log(state,contact.name,'跳过','当天已提交或结果待确认');await save(state);continue;}
   try{
     const prepared=await request(tab.id,'prepare',{contact});
     if(dry)log(state,contact.name,'试运行通过','后台识别目标及输入框成功；未输入或发送消息');
     else{state.attempts[key]=state.attempts[alias]='pending';await save(state);const result=await request(tab.id,'commit',{token:prepared.token,key:contact.key,text:state.message});state.attempts[key]=state.attempts[alias]=result.status;log(state,contact.name,result.status,result.detail);}
   }catch(e){log(state,contact.name,'需检查',e.message);}
   await save(state);
 }
 return state;
}
async function dispatch(action,payload){
 if(action==='load'){const state=await load();return{state,tabs:await targets(),contacts:state.roster};}
 if(action==='scan'){const state=await load();state.tabId=Number(payload.tabId);const tab=await tabFor(state);const result=await request(tab.id,'scan');const contacts=Array.isArray(result)?result:result.contacts;await save(state);return{contacts,state,stats:result.stats};}
 if(action==='addMany'){
  const state=await load();let added=0;for(const c of payload.contacts||[]){if(c.ambiguous||typeof c.key!=='string'||typeof c.name!=='string'||!c.name.trim()||c.name.length>100)continue;if(state.roster.some(old=>old.key===c.key||old.name===c.name))continue;state.roster.push({key:c.key,name:c.name,id:c.id||null,attr:c.attr||null,manual:false,identity:c.identity||'扫描添加'});added++;}await save(state);return{state,added};
 }
 if(action==='add'){
  const state=await load();const name=String(payload.name||'').replace(/[\u200b\ufeff]/g,'').replace(/\s+/g,' ').trim();if(!name||name.length>100)throw new Error('请输入 1～100 字的准确显示名或备注名');
  if(state.roster.some(c=>c.name===name))throw new Error('该好友已在名单中');
  const contact={key:'name:'+name,name,id:null,attr:null,manual:true,identity:'手动添加 · 发送前查找会话'};state.roster.push(contact);await save(state);return{state,contact};
 }
 if(action==='remove'){
  const state=await load();const key=String(payload.key||''),name=String(payload.name||'');if(!key||!name)throw new Error('好友信息无效');
  state.contacts=state.contacts.filter(c=>c.key!==key&&c.name!==name);state.roster=state.roster.filter(c=>c.key!==key&&c.name!==name);state.manualContacts=state.manualContacts.filter(c=>c.key!==key&&c.name!==name);if(!state.contacts.length)state.enabled=false;await save(state);return state;
 }
 if(action==='save'){
  const state=await load();if(!payload.message?.trim()||payload.message.length>300)throw new Error('请输入 1～300 字消息');if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(payload.time))throw new Error('请选择发送时间');
  const contacts=payload.contacts.filter(c=>typeof c.key==='string'&&typeof c.name==='string'&&!c.ambiguous).map(c=>({key:c.key,name:c.name,id:c.id||null,attr:c.attr||null,manual:!!c.manual}));
  if(new Set(contacts.map(c=>c.name)).size!==contacts.length)throw new Error('选中的好友存在重名，请先设置唯一备注');
  if(payload.enabled&&!contacts.length)throw new Error('启用定时前请先勾选好友');Object.assign(state,{contacts,message:payload.message.trim(),time:payload.time,enabled:!!payload.enabled,tabId:Number(payload.tabId)||null});await save(state);return state;
 }
 if(action==='dry')return run(true);if(action==='send')return run(false);
 if(action==='diagnose'){const state=await load();return request((await tabFor(state)).id,'diagnose');}
 throw new Error('未知操作');
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL(''))||message?.source!=='spark-panel')return;
 serial(()=>dispatch(message.action,message.payload||{})).then(data=>reply({ok:true,data}),e=>reply({ok:false,error:e.message}));return true;
});
async function ensureAlarm(){if(!await chrome.alarms.get('spark-minute'))await chrome.alarms.create('spark-minute',{periodInMinutes:1});}
chrome.runtime.onInstalled.addListener(ensureAlarm);chrome.runtime.onStartup.addListener(ensureAlarm);
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name!=='spark-minute')return;serial(async()=>{const state=await load();if(!SparkSchedule.due(state,new Date()))return;state.lastSlot=SparkSchedule.day()+':'+state.time;await save(state);try{await run(false);}catch(e){log(state,'定时任务','需检查',e.message);await save(state);}});});
chrome.action.onClicked.addListener(()=>chrome.runtime.openOptionsPage());ensureAlarm();
