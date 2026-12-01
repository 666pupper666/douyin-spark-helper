(() => {
 'use strict';
 if(globalThis.SparkDOM)return;
 const norm=s=>String(s||'').replace(/[\u200b\ufeff]/g,'').replace(/\s+/g,' ').trim();
 const visible=el=>!!el&&el.isConnected&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).display!=='none';
 const all=(selector,scope=document)=>[...scope.querySelectorAll(selector)].filter(visible);
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 async function until(fn,message,timeout=10000){const end=Date.now()+timeout;while(Date.now()<end){const value=fn();if(value)return value;await wait(200);}throw new Error(message);}
 function click(el){if(!visible(el))throw new Error('页面控件尚未加载');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'mouse'}));el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'mouse'}));el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true}));el.click();}
 const titleSelector='[class*="conversationConversationItemtitle"],[class*="conversationConversationItemTitle"],[class*="conversationConversationItemname" i],[class*="conversationConversationItemnickname" i],[data-e2e="conversation-name"],[data-testid="conversation-name"],[role="listitem"] [class*="name" i],[role="listitem"] [class*="title" i]';
 const rowSelector='[data-conversation-id],[data-session-id],[data-peer-id],[role="listitem"],[data-e2e="conversation-item"],[class*="conversationConversationItem"]';
 const metadataSelector='[class*="time"],[class*="Time"],[class*="badge"],[class*="Badge"],[class*="flame"],[class*="Flame"],[class*="streak"],[class*="Streak"],[class*="spark"],[class*="Spark"],[class*="unread"],[class*="Unread"],[class*="count"],[class*="Count"],[aria-hidden="true"],svg';
 function rowRoot(title){
   const explicit=title.closest('[data-conversation-id],[data-session-id],[data-peer-id],[role="listitem"]');if(explicit)return explicit;
   for(let node=title.parentElement;node&&node!==document.body;node=node.parentElement){const cls=typeof node.className==='string'?node.className:'';if(/conversationConversationItem/i.test(cls)&&!/title|name|time|badge|count/i.test(cls))return node;}
   return title.parentElement;
 }
 function identity(title,name,row){
   for(let node=title;node&&node!==document.body;node=node.parentElement){for(const attr of ['data-conversation-id','data-session-id','data-peer-id']){const id=node.getAttribute(attr);if(id)return{key:attr+':'+id,id,attr,row};}if(node===row)break;}
   return{key:'name:'+name,id:null,attr:null,row};
 }
 function nickname(title){
   const clean=title.cloneNode(true);clean.querySelectorAll(metadataSelector).forEach(el=>el.remove());return norm(clean.textContent);
 }
 function rows(){
   const candidates=all(titleSelector).filter(el=>!el.matches(metadataSelector)&&!el.closest('[data-stack-layer="chat"]'));
   // Some rows without a flame use a generic name node instead of a title node.
   for(const row of all(rowSelector).filter(el=>!el.closest('[data-stack-layer="chat"]'))){
     if(candidates.some(el=>row===el||row.contains(el)))continue;
     const names=all('[data-e2e="conversation-name"],[data-testid="conversation-name"],[class*="nickname" i],[class*="name" i],[class*="title" i]',row).filter(el=>!el.matches(metadataSelector)&&!el.closest('[class*="preview" i],[class*="lastMessage" i]'));
     candidates.push(...names);
   }
   // A title wrapper can include the name, flame count and last-message time.
   // Prefer its innermost matching name node rather than reading both wrapper and child.
   const leaves=candidates.filter(el=>!candidates.some(child=>child!==el&&el.contains(child)));
   const byRow=new Map();
   for(const title of leaves){const name=nickname(title);if(!name||name.length>100)continue;const row=rowRoot(title);const score=title.matches('[data-e2e="conversation-name"],[data-testid="conversation-name"]')?100:/nickname|name/i.test(String(title.className))?50:20;const previous=byRow.get(row);if(!previous||score>previous.score)byRow.set(row,{...identity(title,name,row),name,title,score});}
   return [...byRow.values()];
 }
 function serial(row){return{key:row.key,name:row.name,id:row.id,attr:row.attr,identity:row.id?'会话标识':'显示名（网页未提供会话标识）'};}
 async function openMessages(){
   if(rows().length)return;
   const entry=await until(()=>{const controls=all('button,a,[role="button"],span,div').filter(el=>/^(消息|私信)(?:\s*[（(]?\d+\+?[）)]?)?$/.test(norm(el.getAttribute('aria-label')||el.textContent)));const leaves=controls.filter(el=>!controls.some(other=>other!==el&&el.contains(other)));return leaves.length===1?leaves[0]:null;},'未识别到唯一消息入口，请检查抖音登录状态或先手动展开消息列表');
   click(entry);await until(()=>rows().length,'消息列表没有加载，请检查登录状态或先打开消息列表');
 }
 function scrollParent(row){for(let p=row?.title.parentElement;p&&p!==document.body;p=p.parentElement)if(p.scrollHeight>p.clientHeight+10&&/auto|scroll/.test(getComputedStyle(p).overflowY))return p;return null;}
 async function scan(){
   await openMessages();const found=new Map(),names=new Map(),maxCounts=new Map();const initial=scrollParent(rows()[0]);if(initial){initial.scrollTop=0;await wait(350);}let bottomRetries=0,previousSignature='',complete=false;const started=Date.now();
   for(let page=0;page<240&&Date.now()-started<90000;page++){
     const list=rows();for(const row of list){const values=names.get(row.name)||new Set();values.add(row.key);names.set(row.name,values);maxCounts.set(row.name,Math.max(maxCounts.get(row.name)||0,list.filter(r=>r.name===row.name).length));if(!found.has(row.key))found.set(row.key,serial(row));}
     const p=scrollParent(list[0]);if(!p){complete=true;break;}
     const signature=p.scrollHeight+':'+list.map(r=>r.key).join('|');
     if(p.scrollTop+p.clientHeight>=p.scrollHeight-3){bottomRetries=signature===previousSignature?bottomRetries+1:0;previousSignature=signature;if(bottomRetries>=3){complete=true;break;}p.dispatchEvent(new Event('scroll',{bubbles:true}));await wait(500);continue;}
     bottomRetries=0;previousSignature=signature;p.scrollTop+=Math.max(100,p.clientHeight*.8);p.dispatchEvent(new Event('scroll',{bubbles:true}));await wait(350);
   }
   // Equal display names without stable identifiers are unsafe, including duplicate rendered rows.
   for(const value of found.values())value.ambiguous=(maxCounts.get(value.name)||0)>1||(names.get(value.name)?.size||0)>1;
   globalThis.SparkDOM.lastScan={complete,count:found.size,reason:complete?'已到达当前网页列表末尾':'达到扫描时长或滚动次数上限，结果可能不完整'};return [...found.values()];
 }
 function chat(){
   const candidates=all('[data-stack-layer="chat"],[data-e2e="chat-panel"],[role="dialog"]');
   const matching=candidates.filter(scope=>all('textarea,[contenteditable="true"],[role="textbox"]',scope).length);
   if(matching.length!==1)throw new Error('聊天面板未能唯一识别。请在抖音打开目标聊天，再试运行；扩展不会录位置。');return matching[0];
 }
 function headerMatches(scope,contact){
   const candidates=all('header a,[role="heading"],h1,h2,h3,a[href*="/user/"],[class*="header"] [class*="name"],[class*="Header"] [class*="name"],[class*="header"] [class*="title"],[class*="Header"] [class*="Title"],[class*="header"][class*="name"],[class*="Header"][class*="Name"]',scope);
   const headers=candidates.filter(el=>norm(el.textContent)===contact.name&&!el.closest('[class*="MessageItem"],[class*="messageItem"],[class*="MessageBoxContent"]'));
   if(!headers.length)return false;
   if(contact.id){for(let el=headers[0],i=0;el&&i<6;el=el.parentElement,i++){const id=el.getAttribute(contact.attr);if(id)return id===contact.id;}}
   return true;
 }
 function editorFor(scope){const editors=all('textarea,[contenteditable="true"],[role="textbox"]',scope).filter(el=>!el.matches('[disabled],[readonly]')&&(el.matches('textarea')||el.isContentEditable));const unique=editors.filter(el=>!editors.some(other=>other!==el&&el.contains(other)));if(unique.length!==1)throw new Error('输入框未能唯一识别，已停止');return unique[0];}
 function textOf(el){return 'value'in el?el.value:el.innerText;}
 async function prepare(contact){
   if(!contact?.key||!contact.name)throw new Error('好友配置无效');
   let scope;try{scope=chat();if(!headerMatches(scope,contact))scope=null;}catch{}
   if(!scope){
     await openMessages();let matches=[];const initial=scrollParent(rows()[0]);if(initial){initial.scrollTop=0;await wait(350);}
     for(let page=0;page<60;page++){
       const list=rows();matches=list.filter(r=>(contact.manual||r.key===contact.key)&&r.name===contact.name);if(matches.length)break;
       const p=scrollParent(list[0]);if(!p)break;if(page===0)p.scrollTop=0;else p.scrollTop+=Math.max(200,p.clientHeight*.8);await wait(250);
     }
     if(matches.length!==1)throw new Error('未找到唯一好友会话，请重新读取列表；重名好友需设置唯一备注');
     click(matches[0].title);
     scope=await until(()=>{try{const s=chat();return headerMatches(s,contact)?s:null;}catch{return null;}},'没有打开匹配的好友聊天，已停止，未输入消息');
   }
   const editor=editorFor(scope);if(norm(textOf(editor)))throw new Error('输入框已有草稿，已停止；请先处理草稿');return{scope,editor};
 }
 const pending=new Map();
 async function preflight(contact){const{editor}=await prepare(contact);pending.clear();const token=crypto.randomUUID();pending.set(token,{contact,editor,until:Date.now()+30000});return{token,name:contact.name,key:contact.key};}
 function countMessage(scope,text,editor){return all('p,span,div',scope).filter(el=>!editor.contains(el)&&!el.contains(editor)&&norm(el.textContent)===norm(text)&&![...el.children].some(c=>norm(c.textContent)===norm(text))).length;}
 async function commit(token,text,key){
   const item=pending.get(token);pending.delete(token);if(!item||item.until<Date.now()||item.contact.key!==key)throw new Error('发送前检查已过期，请重新运行');
   if(typeof text!=='string'||!text.trim()||text.length>300)throw new Error('消息内容无效');
   const scope=chat();if(!headerMatches(scope,item.contact)||editorFor(scope)!==item.editor)throw new Error('聊天对象或输入框已变化，已停止');
   const editor=item.editor;if(norm(textOf(editor)))throw new Error('输入框新增了草稿，已停止');
   const before=countMessage(scope,text,editor);
   editor.focus({preventScroll:true});
   if(editor.matches('textarea,input')){const proto=editor.matches('textarea')?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(editor,text);editor.dispatchEvent(new Event('input',{bubbles:true}));}
   else{if(!document.execCommand('insertText',false,text)){editor.textContent=text;editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));}}
   if(norm(textOf(editor))!==norm(text)||!headerMatches(chat(),item.contact))throw new Error('网页没有接受消息输入，结果待检查，今天不会自动重发');
   const buttons=all('button,[role="button"],[data-e2e]',scope).filter(el=>/^(发送|发送消息)$/.test(norm(el.getAttribute('aria-label')||el.getAttribute('title')||el.textContent))&&!el.matches('[disabled],[aria-disabled="true"]'));
   if(buttons.length===1)click(buttons[0]);else if(buttons.length===0)editor.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));else throw new Error('发送按钮不唯一，已停止，输入文字保留在聊天框');
   try{await until(()=>!norm(textOf(editor))&&countMessage(scope,text,editor)>before,'消息结果未确认',12000);return{status:'已提交',detail:'聊天中出现新消息；投递及火花状态以抖音实际显示为准'};}catch{return{status:'结果待确认',detail:'请查看抖音聊天，今天不会自动重发'};}
 }
 function diagnose(){return{url:location.origin+location.pathname,visibility:document.visibilityState,rows:rows().length,chatLayers:all('[data-stack-layer="chat"]').length,editorCount:all('textarea,[contenteditable="true"]').length,classes:[...new Set(all('[data-stack-layer],textarea,[contenteditable="true"],'+titleSelector).map(el=>el.className).filter(x=>typeof x==='string'))].slice(0,25)};}
 globalThis.SparkDOM={scan,prepare,preflight,commit,diagnose,norm};
})();
