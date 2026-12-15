(() => {
  "use strict";
  const root=document.getElementById("shrine-gallery-cards-grid");
  if(!root)return;
  function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
  async function download(card,button){
    button.disabled=true;button.textContent="OPENING THE SEAL...";
    try{
      const response=await fetch("/api/gallery-card/download?id="+encodeURIComponent(card.id),{credentials:"same-origin",cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"The card could not be opened.");
      const link=document.createElement("a");link.href=data.url;link.download="";link.rel="noopener";link.textContent="DOWNLOAD COMPLETE VIDEO";
      document.body.append(link);link.click();link.remove();
      button.textContent="DOWNLOAD LINK ISSUED";
    }catch(error){button.textContent=error.message;button.disabled=false;}
  }
  async function load(){
    try{
      const response=await fetch("/api/gallery-cards",{credentials:"same-origin",cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"The card archive is unavailable.");
      root.replaceChildren();
      if(!data.authenticated){root.append(el("p","shrine-card-empty","Bind your signet to reveal cards sealed to your soul."));return;}
      if(!(data.cards||[]).length){root.append(el("p","shrine-card-empty","No Shrine Cards have yet been bound to this soul. Offer Soul Tribute at the Shrine to earn one."));return;}
      data.cards.forEach(card=>{
        const article=el("article","shrine-gallery-card");
        article.append(el("span","shrine-card-rarity",String(card.rarity||"common").toUpperCase()));
        article.append(el("h3","",card.title||"Unnamed Shrine Card"));
        article.append(el("p","",Number(card.duration_seconds).toFixed(2)+" seconds · "+card.tribute_paid+" Soul Tribute"));
        article.append(el("time","",new Date(card.created_at).toLocaleDateString()));
        const button=el("button","interactive","DOWNLOAD COMPLETE VIDEO");button.type="button";
        button.addEventListener("click",()=>download(card,button));
        article.append(button);root.append(article);
      });
    }catch(error){root.replaceChildren(el("p","shrine-card-empty",error.message));}
  }
  load();
  document.addEventListener("netherworld:identity-ready",load);
})();
