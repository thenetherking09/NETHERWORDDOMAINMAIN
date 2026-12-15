document.addEventListener("DOMContentLoaded",()=>{
function renderChronicle(){const list=document.getElementById("realm-event-list");if(!list||!window.NetherWorldState)return;const events=window.NetherWorldState.get().events||[];list.replaceChildren();if(!events.length){const p=document.createElement("p");p.textContent="Events will appear as the realm changes.";list.append(p);return}events.slice(0,8).forEach(event=>{const row=document.createElement("div");const title=event.name||event.type||"realm event";row.textContent=String(title).replaceAll("_"," ").toUpperCase();const time=document.createElement("span");time.className="realm-event-time";time.textContent=new Date(event.at||Date.now()).toLocaleString();row.append(time);list.append(row)})}
const viewport=document.getElementById("realm-map-viewport"),world=document.getElementById("realm-map-world"),panel=document.getElementById("map-location-panel");if(!viewport||!world)return;
let scale=.72,x=0,y=0,drag=false,moved=false,sx=0,sy=0,startX=0,startY=0;
const history=[],forward=[],locations=[...document.querySelectorAll(".realm-location")];
const STORAGE_KEY="nether-discovered-locations";
let discovered;try{const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||"[]");discovered=new Set(Array.isArray(saved)?saved:[])}catch{discovered=new Set()}
const snapshot=()=>({x,y,scale});
function apply(){world.style.transform="translate(calc(-50% + "+x+"px),calc(-50% + "+y+"px)) scale("+scale+")"}
function remember(){history.push(snapshot());if(history.length>40)history.shift();forward.length=0}
function restore(state){({x,y,scale}=state);apply()}
function center(){remember();x=0;y=0;scale=.72;apply()}
function zoom(delta){remember();scale=Math.max(.42,Math.min(1.65,scale+delta));apply()}
function goBack(){const prev=history.pop();if(!prev)return;forward.push(snapshot());restore(prev)}
function goForward(){const next=forward.pop();if(!next)return;history.push(snapshot());restore(next)}
function updateDiscovery(){const count=document.getElementById("map-discovered-count");if(count)count.textContent=String(discovered.size);locations.forEach(b=>b.classList.toggle("discovered",discovered.has(b.dataset.location)))}
function reveal(button){discovered.add(button.dataset.location);try{localStorage.setItem(STORAGE_KEY,JSON.stringify([...discovered]))}catch{}window.NetherWorldState?.discover(button.dataset.location);updateDiscovery()}
function showPanel(button,status,description){panel.querySelector("span").textContent=status;panel.querySelector("strong").textContent=button.dataset.location;panel.querySelector("p").textContent=description}
viewport.addEventListener("pointerdown",e=>{drag=true;moved=false;viewport.classList.add("dragging");sx=e.clientX;sy=e.clientY;startX=x;startY=y;viewport.setPointerCapture(e.pointerId)});
viewport.addEventListener("pointermove",e=>{if(!drag)return;const dx=e.clientX-sx,dy=e.clientY-sy;if(Math.abs(dx)+Math.abs(dy)>5)moved=true;x=startX+dx;y=startY+dy;apply()});
viewport.addEventListener("pointerup",()=>{if(!drag)return;drag=false;viewport.classList.remove("dragging");if(moved){history.push({x:startX,y:startY,scale});forward.length=0}});
viewport.addEventListener("pointercancel",()=>{drag=false;viewport.classList.remove("dragging")});
viewport.addEventListener("wheel",e=>{e.preventDefault();zoom(e.deltaY<0?.08:-.08)},{passive:false});
document.getElementById("map-zoom-in")?.addEventListener("click",()=>zoom(.12));
document.getElementById("map-zoom-out")?.addEventListener("click",()=>zoom(-.12));
document.getElementById("map-home")?.addEventListener("click",center);
document.getElementById("map-back")?.addEventListener("click",goBack);
document.getElementById("map-forward")?.addEventListener("click",goForward);
document.querySelectorAll(".map-layer").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll(".map-layer").forEach(b=>b.classList.remove("active"));button.classList.add("active");const layer=button.dataset.layer;locations.forEach(location=>location.classList.toggle("layer-hidden",layer!=="all"&&location.dataset.layer!==layer))}));
locations.forEach(button=>button.addEventListener("click",e=>{if(moved){e.preventDefault();moved=false;return}remember();const locked=button.dataset.locked==="true"&&!discovered.has(button.dataset.location)&&!window.NetherWorldState?.hasSigil("SHRINE_GATE");const location=button.dataset.location;const description=button.querySelector("small")?.textContent||"The realm remembers your arrival.";
if(locked){showPanel(button,"SEALED LOCATION","A sigil bars this chamber. Find the Blackthorn sigil and return when the gate recognizes your mark.");return}
reveal(button);showPanel(button,"DISCOVERED LOCATION",description);if(button.dataset.location==="SEALED SHRINE")window.NetherWorldState?.event("shrine_entered",{location:"SEALED SHRINE"});
const href=button.dataset.href;if(href&&href!=="#")setTimeout(()=>{window.location.href=href},180)}));
updateDiscovery();renderChronicle();window.addEventListener("netherworld:state",renderChronicle);document.getElementById("clear-realm-events")?.addEventListener("click",()=>{const s=window.NetherWorldState?.get();if(s){s.events=[];try{localStorage.setItem("netherworld-state-v1",JSON.stringify(s))}catch{}renderChronicle()}});apply()});