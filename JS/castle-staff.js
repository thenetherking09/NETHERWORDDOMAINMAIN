const drawer=document.getElementById("castle-staff-drawer");
const list=document.getElementById("castle-staff-list");
const openButton=document.getElementById("open-castle-staff-btn");
const closeButton=document.getElementById("close-castle-staff-btn");
const locationNames={
  castle_gate:"Castle Gate",grand_hall:"Grand Guest Hall",oracle_walkway:"Oracle Walkway",
  envoy_walkway:"Envoy Walkway",community_hall:"Community Hall",gallery_wing:"Gallery Wing",
  chamber_of_souls:"Chamber of Souls",imperial_sanctum:"Imperial Sanctum"
};
const roleNames={
  senior_chambermaid:"Senior Chambermaid",castle_guide:"Castle Guide",gate_guard:"Gate Guard",
  gallery_attendant:"Gallery Attendant",imperial_attendant:"Imperial Attendant",
  archive_attendant:"Archive Attendant",castle_staff:"Castle Household"
};
const actionNames={talk:"SPEAK",help:"ASK FOR ASSISTANCE",navigate:"GET DIRECTIONS"};
let registryLoaded=false;
let identity=null;

function element(tag,className,text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined)node.textContent=text;
  return node;
}
function roleName(npc){return roleNames[npc.metadata?.role]||"Castle Household";}
function addressFor(person,firstMeeting){
  const rank=String(person?.rank||"Commoner");
  const title=String(person?.title||rank).toLowerCase();
  if(title.includes("empress"))return "Your Imperial Majesty";
  if(rank==="Emperor")return firstMeeting?"Your Imperial Majesty":"Sire";
  if(rank==="King")return title.includes("queen")?"Your Majesty":firstMeeting?"Your Majesty":"Sire";
  if(title.includes("duchess")||title.includes("duke"))return "Your Grace";
  if(title.includes("marchioness")||title.includes("marquise"))return "Your Ladyship";
  if(title.includes("marquis"))return "Your Lordship";
  if(title.includes("countess"))return "My Lady";
  if(rank==="Count")return "My Lord";
  return "honoured guest";
}
function setStatus(message,isError=false){
  list.replaceChildren(element("p","castle-staff-intro",message));
  if(isError)list.firstChild?.setAttribute("role","alert");
}
function composeDialogue(npc,action,person,firstMeeting,result){
  const address=addressFor(person,firstMeeting);
  const role=String(npc.metadata?.role||npc.staff_role||"castle_staff");
  const name=String(npc.name||"the attendant");
  if(action==="talk"){
    return firstMeeting
      ? "Good day, "+address+". I am "+name+". The household is at your service; please ask if you need guidance."
      : "Welcome back, "+address+". Is there anything I may arrange or explain?";
  }
  if(action==="help"){
    const assistance={
      senior_chambermaid:"I can assist with guest chambers, household arrangements and the proper channels for chamber service.",
      castle_guide:"I can explain the castle floors, public halls and the corridors your Signet is permitted to enter.",
      gate_guard:"I can help with the entrance, the Grand Hall threshold and safe passage through the public approaches.",
      gallery_attendant:"I can help you find any of the ten Gallery Wing corridors, including the Hall of Fame.",
      archive_attendant:"I can help locate an archive corridor, explain its collection or guide you through the Hall of Fame.",
      imperial_attendant:"I can assist within the Imperial Sanctum. Entry remains governed by the sovereign seal.",
      castle_staff:"I can explain the facilities and arrange assistance appropriate to my household duties."
    };
    return assistance[role]||assistance.castle_staff;
  }
  const destination=String(result?.destination||"").trim();
  const directions=String(result?.directions||"").trim();
  if(destination==="Imperial Chamber" && !((person?.permissions||[]).includes("chamber.imperial")||person?.rank==="Emperor")){
    return "That passage is reserved for members bearing explicit Imperial Sanctum authorization. I can direct you to a public hall instead.";
  }
  if(destination && directions) return "Certainly, "+address+". "+directions;
  return result?.message||"I can guide you through the castle's authorized public corridors.";
}
async function request(url,options={}){
  const response=await fetch(url,{credentials:"same-origin",cache:"no-store",...options});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"The household registry did not answer.");
  return data;
}
function renderStaff(npc){
  const card=element("article","castle-staff-card");
  const head=element("div");
  head.append(element("span","castle-staff-role",roleName(npc)+" · "));
  head.append(element("span","castle-staff-location",locationNames[npc.location]||"Castle"));
  card.append(head,element("h3","",npc.name||"Castle Attendant"));
  card.append(element("p","castle-staff-description",npc.description||"A member of the castle household."));
  const dialogue=element("p","castle-staff-dialogue","The attendant awaits your words.");
  dialogue.setAttribute("aria-live","polite");
  card.append(dialogue);
  const actions=element("div","castle-staff-actions");
  (npc.available_actions||["talk","help","navigate"]).filter(a=>actionNames[a]).forEach(action=>{
    const button=element("button","",actionNames[action]);
    button.type="button";
    button.addEventListener("click",async()=>{
      actions.querySelectorAll("button").forEach(b=>b.disabled=true);
      try{
        const data=await request("/api/castle-staff",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action:"interact",location:npc.location,npcId:npc.id,interaction:action})
        });
        const result=data.result||{};
        const meetingKey="castle.staff.met."+String(identity?.id||"guest")+"."+npc.id;
        const firstMeeting=!sessionStorage.getItem(meetingKey);
        dialogue.textContent=composeDialogue(npc,action,identity,firstMeeting,result);
        sessionStorage.setItem(meetingKey,"1");
      }catch(error){dialogue.textContent=error.message;}
      finally{actions.querySelectorAll("button").forEach(b=>b.disabled=false);}
    });
    actions.append(button);
  });
  card.append(actions);
  return card;
}
async function loadRegistry(){
  if(!list)return;
  setStatus("The household registry is being consulted…");
  try{
    const data=await request("/api/castle-staff");
    identity=data.identity||null;
    list.replaceChildren();
    if(!data.npcs?.length){setStatus("No household staff are currently listed for your permitted areas.");return;}
    data.npcs.forEach(npc=>list.append(renderStaff(npc)));
    registryLoaded=true;
  }catch(error){setStatus(error.message,true);}
}
openButton?.addEventListener("click",()=>{
  if(!drawer)return;
  drawer.hidden=!drawer.hidden;
  if(!drawer.hidden&&!registryLoaded)loadRegistry();
});
closeButton?.addEventListener("click",()=>{if(drawer)drawer.hidden=true;});
