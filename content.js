(() => {
 if(globalThis.__sparkContentReady)return;globalThis.__sparkContentReady=true;
 chrome.runtime.onMessage.addListener((message,sender,reply)=>{
   if(sender.id!==chrome.runtime.id||message?.source!=='spark-helper')return;
   const actions={ping:()=>true,scan:async()=>{const contacts=await SparkDOM.scan();return{contacts,stats:SparkDOM.lastScan};},prepare:()=>SparkDOM.preflight(message.contact),commit:()=>SparkDOM.commit(message.token,message.text,message.key),diagnose:()=>SparkDOM.diagnose()};
   if(!actions[message.action])return;
   Promise.resolve().then(actions[message.action]).then(data=>reply({ok:true,data}),e=>reply({ok:false,error:e.message}));return true;
 });
})();
