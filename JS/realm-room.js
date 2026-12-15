document.addEventListener("DOMContentLoaded",()=>{const key=document.body.className.match(/(?:^|\s)(village|forest|shrine)-room(?:\s|$)/)?.[1];if(!key)return;
const names={village:"ABANDONED VILLAGE",forest:"BLACKTHORN FOREST",shrine:"SEALED SHRINE"};const name=names[key];const status=document.getElementById("room-status");const button=document.getElementById("mark-discovered");
const state=window.NetherWorldState;const hasSigil=state?.hasSigil("SHRINE_GATE");
if(key==="shrine"&&!hasSigil){if(status)status.textContent="The shrine gate rejects you. A blackthorn sigil is required to enter this chamber.";if(button){button.textContent="GATE SEALED — FIND THE SIGIL";button.disabled=true}return}
state?.discover(name);if(status)status.textContent=name+" has been recorded in the living realm.";
if(key==="forest"){const sigil=document.getElementById("forest-sigil");if(sigil&&!state.hasSigil("SHRINE_GATE"))sigil.addEventListener("click",()=>{state.addSigil("SHRINE_GATE");state.flag("forest-sigil-found");sigil.textContent="SIGIL CLAIMED ✦";if(status)status.textContent="The blackthorn sigil answers your hand. The Sealed Shrine may now recognize you."});}
button?.addEventListener("click",()=>{state?.discover(name);if(status)status.textContent="DISCOVERY CONFIRMED — "+name+" is recorded in your Netherworld expedition."});
});