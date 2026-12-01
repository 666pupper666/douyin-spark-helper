globalThis.SparkSchedule={
 day:(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),
 due(state,now){const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);const minute=s=>Number(s.slice(0,2))*60+Number(s.slice(3));return state.enabled&&state.contacts.length>0&&minute(time)>=minute(state.time)&&minute(time)-minute(state.time)<5&&state.lastSlot!==this.day(now)+':'+state.time;}
};
