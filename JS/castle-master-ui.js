import { CASTLE_MASTER, castleFloorForRank } from "/lib/castle-master-config.mjs";

const state={muted:false,volume:.55,location:"grand_hall"};

function ensureLocationPlaque(){
  const viewport=document.getElementById("castle-viewport");
  if(!viewport || document.getElementById("castle-master-location")) return;
  const plaque=document.createElement("div");
  plaque.id="castle-master-location";
  plaque.className="castle-master-location";
  plaque.setAttribute("aria-live","polite");
  plaque.innerHTML='<span class="kicker">NETHERWORLD CASTLE · CURRENT LOCATION</span><strong>Grand Hall</strong><span>First Floor · Public Reception</span>';
  viewport.appendChild(plaque);

  const audio=document.createElement("div");
  audio.className="castle-master-audio";
  audio.innerHTML='<button type="button" id="castle-mute-btn" aria-pressed="false">AUDIO ON</button><button type="button" id="castle-volume-down" aria-label="Lower ambience">−</button><button type="button" id="castle-volume-up" aria-label="Raise ambience">+</button>';
  viewport.appendChild(audio);

  const mute=audio.querySelector("#castle-mute-btn");
  mute.addEventListener("click",()=>{state.muted=!state.muted; mute.textContent=state.muted?"AUDIO OFF":"AUDIO ON"; mute.setAttribute("aria-pressed",String(state.muted)); applyAudioPreferences();});
  audio.querySelector("#castle-volume-down").addEventListener("click",()=>{state.volume=Math.max(0,state.volume-.1); applyAudioPreferences();});
  audio.querySelector("#castle-volume-up").addEventListener("click",()=>{state.volume=Math.min(1,state.volume+.1); applyAudioPreferences();});
}

function applyAudioPreferences(){
  document.querySelectorAll("audio").forEach(a=>{a.muted=state.muted;a.volume=state.volume;});
  try{localStorage.setItem("nether-castle-audio",JSON.stringify({muted:state.muted,volume:state.volume}));}catch{}
}

function restoreAudioPreferences(){
  try{
    const saved=JSON.parse(localStorage.getItem("nether-castle-audio")||"null");
    if(saved){state.muted=Boolean(saved.muted);state.volume=Number.isFinite(saved.volume)?Math.max(0,Math.min(1,saved.volume)):.55;}
  }catch{}
}

function setLocation(name,detail){
  const plaque=document.getElementById("castle-master-location");
  if(!plaque) return;
  const strong=plaque.querySelector("strong"), span=plaque.querySelector("span:last-child");
  if(strong) strong.textContent=name;
  if(span) span.textContent=detail;
}

function inferLocation(){
  const floor=document.querySelector(".floor-btn.active")?.dataset.floor||"all";
  const map={
    all:["Grand Hall","Castle overview · all floors"],
    b1:["Chamber of Souls","Basement · Private member realm"],
    f1:["Grand Hall","First Floor · Public reception and lower nobility"],
    f2:["Gallery Wing","Second Floor · Ten gallery corridors and upper nobility"],
    f3:["Imperial Sanctum","Third Floor · Restricted imperial level"]
  };
  const item=map[floor]||map.all;
  setLocation(item[0],item[1]);
}

function installCastleGuardrails(){
  const forbidden=CASTLE_MASTER.forbiddenGameplay;
  const text=()=>document.body?.innerText?.toLowerCase()||"";
  const legacyLinks=[...document.querySelectorAll("a[href]")].filter(a=>{
    const href=a.getAttribute("href")||"";
    return forbidden.some(term=>href.toLowerCase().includes(term.replaceAll("_","-")));
  });
  legacyLinks.forEach(a=>a.remove());

  const observer=new MutationObserver(()=>{
    document.querySelectorAll("a[href]").forEach(a=>{
      const href=(a.getAttribute("href")||"").toLowerCase();
      if(forbidden.some(term=>href.includes(term.replaceAll("_","-")))) a.remove();
    });
  });
  observer.observe(document.body,{subtree:true,childList:true});

  window.NethernCastle={config:CASTLE_MASTER,castleFloorForRank,setLocation,installCastleGuardrails};
  void text;
}

restoreAudioPreferences();
document.addEventListener("DOMContentLoaded",()=>{
  ensureLocationPlaque();
  inferLocation();
  applyAudioPreferences();
  installCastleGuardrails();
  document.querySelectorAll(".floor-btn").forEach(btn=>btn.addEventListener("click",()=>setTimeout(inferLocation,40)));
  window.addEventListener("netherworld:identity-ready",inferLocation);
  window.addEventListener("netherworld:identity-refresh",inferLocation);
});
