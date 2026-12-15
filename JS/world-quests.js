(()=>{"use strict";
const root=document.getElementById("world-interactions");if(!root)return;
const locationKey=document.body.classList.contains("village-room")?"village":document.body.classList.contains("forest-room")?"forest":document.body.classList.contains("shrine-room")?"shrine":"";
if(!locationKey)return;
const make=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=value;return el};
async function request(url,options){const response=await fetch(url,{credentials:"same-origin",cache:"no-store",...options});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"The chronicle did not answer.");return data}
function status(message,isError=false){let el=root.querySelector("[data-quest-status]");if(!el){el=make("p","world-action-status");el.dataset.questStatus="true";root.append(el)}el.textContent=message;el.dataset.state=isError?"error":"ok"}
function renderQuest(quest){
 const card=make("article","world-npc-card world-quest-card");
 card.append(make("span","world-npc-faction","CHRONICLE · "+String(quest.location||locationKey).toUpperCase()));
 card.append(make("h3","",quest.title||"Unwritten Quest"));
 card.append(make("p","world-npc-description",quest.description||"The chronicle offers no further detail."));
 const player=quest.player||{},target=Math.max(1,Number(quest.objective_target)||1),progress=Math.max(0,Number(player.progress)||0);
 let state=String(player.status||"available");if(state==="active"&&progress>=target)state="ready";
 card.append(make("p","world-quest-progress",state==="completed"?"SEALED · COMPLETED":state==="ready"?"OBJECTIVE FULFILLED · REWARD AWAITS":state==="active"?"IN PROGRESS · "+progress+" / "+target:"AVAILABLE TO ACCEPT"));
 if(Number(quest.reward_tribute)>0)card.append(make("p","world-quest-reward","REWARD · "+Number(quest.reward_tribute)+" SOUL TRIBUTE"));
 const action=state==="available"?"accept":state==="ready"?"claim":"";
 if(action){const button=make("button","interactive",action==="accept"?"ACCEPT QUEST":"CLAIM REWARD");button.type="button";button.addEventListener("click",()=>perform(button,quest,action));card.append(button)}
 if(state==="active"){const abandon=make("button","interactive world-quest-abandon","ABANDON QUEST");abandon.type="button";abandon.addEventListener("click",()=>perform(abandon,quest,"abandon"));card.append(abandon)}
 return card;
}
async function perform(button,quest,action){
 button.disabled=true;
 try{
  const data=await request("/api/world/quests",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({questKey:quest.quest_key,action})});
  status(data.result?.message||(action==="accept"?"The quest is now bound to your chronicle.":action==="claim"?"The reward has been sealed to your name.":"The quest has been released from your chronicle."));
  window.NetherWorldState?.event("world_quest_"+action,{questKey:quest.quest_key,location:locationKey});
  window.NetherWorldIdentityEngine?.hydrate();
  await load();
 }catch(error){status(error.message,true);button.disabled=false}
}
async function load(){
 let section=root.querySelector("[data-world-quests]");
 if(!section){section=make("section","world-quests");section.dataset.worldQuests="true";const heading=make("div","world-interactions-heading");heading.append(make("span","world-npc-faction","PERSISTENT STORYLINE"),make("h2","","THE CHRONICLE OF THE LIVING REALM"),make("p","","Accept a task, let your actions shape its progress, and return to claim the reward recorded in your name."));section.append(heading);root.append(section)}
 try{
  const data=await request("/api/world/quests?location="+encodeURIComponent(locationKey));
  section.querySelectorAll(".world-quest-card,.world-empty").forEach(el=>el.remove());
  if(!data.quests?.length)section.append(make("p","world-empty","No active quests are recorded in this place yet."));
  (data.quests||[]).forEach(quest=>section.append(renderQuest(quest)));
 }catch(error){section.querySelectorAll(".world-quest-card,.world-empty").forEach(el=>el.remove());section.append(make("p","world-empty",error.message))}
}
async function sync(){try{await request("/api/world/quests",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"sync"})})}catch{}await load()}
window.addEventListener("netherworld:world-action",sync);
if(root.querySelector("[data-world-status]"))load();else window.addEventListener("netherworld:world-ready",load,{once:true});
})();