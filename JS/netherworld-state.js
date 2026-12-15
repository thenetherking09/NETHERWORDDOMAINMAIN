(()=>{"use strict";
const KEY="netherworld-state-v2",VISITOR="nether-visitor-key";
const defaults={discoveries:[],sigils:[],events:[],flags:{},mood:"WATCHFUL",version:2,persisted:false};
function visitorKey(){let k=localStorage.getItem(VISITOR);if(!k){k=crypto.randomUUID();localStorage.setItem(VISITOR,k)}return k}
function read(){try{return {...defaults,...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch{return {...defaults}}}
function write(state){try{localStorage.setItem(KEY,JSON.stringify(state));window.dispatchEvent(new CustomEvent("netherworld:state",{detail:state}))}catch{}return state}
async function sync(payload){try{const r=await fetch("/api/realm-state",{method:"POST",headers:{"Content-Type":"application/json","x-nether-visitor":visitorKey()},credentials:"same-origin",body:JSON.stringify({...payload,visitorKey:visitorKey(),signet:localStorage.getItem("user-signet")||""}),keepalive:true});return r.ok?await r.json():null}catch{return null}}
async function hydrate(){try{const r=await fetch("/api/realm-state?visitorKey="+encodeURIComponent(visitorKey()),{headers:{"x-nether-visitor":visitorKey()},credentials:"same-origin",cache:"no-store"});if(!r.ok)return;const data=await r.json();if(data.success&&data.state){write({...defaults,...data.state,persisted:true})}}catch{}}
window.NetherWorldState={
 get:read,
 visitorKey,
 hydrate,
 discover(name){const s=read();if(!s.discoveries.includes(name)){s.discoveries.push(name);s.events.unshift({type:"discovery",name,at:new Date().toISOString()});s.events=s.events.slice(0,100);write(s);sync({action:"event",eventType:"discovery",location:name,payload:{}})}return s},
 hasDiscovery:name=>read().discoveries.includes(name),
 addSigil(name){const s=read();if(!s.sigils.includes(name)){s.sigils.push(name);s.events.unshift({type:"sigil",name,at:new Date().toISOString()});s.events=s.events.slice(0,100);write(s);sync({action:"sigil",sigil:name,payload:{}})}return s},
 hasSigil:name=>read().sigils.includes(name),
 flag(name,value=true){const s=read();s.flags[name]=value;s.events.unshift({type:"flag",name,value,at:new Date().toISOString()});s.events=s.events.slice(0,100);write(s);sync({action:"flag",flag:name,value,payload:{}});return s},
 setMood(mood){const s=read();s.mood=mood;write(s);sync({action:"mood",mood,payload:{}});return s},
 event(type,payload={}){const s=read();s.events.unshift({type,payload,at:new Date().toISOString()});s.events=s.events.slice(0,100);write(s);sync({action:"event",eventType:type,payload});return s},
 summary(){const s=read();return {discoveries:s.discoveries.length,sigils:s.sigils.length,events:s.events.length,mood:s.mood,flags:s.flags,persisted:s.persisted}},
 reset(){write({...defaults,persisted:false})}
};
visitorKey();hydrate();
})();