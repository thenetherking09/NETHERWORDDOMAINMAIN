document.addEventListener("DOMContentLoaded", () => {
  const pages = {
    OTM: "../HTML/gallery-otm.html",
    CLEAVE: "../HTML/gallery-cleave.html",
    TAPE: "../HTML/gallery-tape.html"
  };

  const decorate = () => {
    document.querySelectorAll("#folder-hub-grid .folder-card").forEach(card => {
      if (card.querySelector(".dedicated-vault-link")) return;
      const title = card.querySelector(".folder-title")?.textContent?.trim();
      const href = pages[title?.replace(/\s+/g, "")] || pages[title];
      if (!href) return;
      const link = document.createElement("a");
      link.className = "dedicated-vault-link interactive";
      link.href = href;
      link.textContent = "ENTER DEDICATED VAULT →";
      link.addEventListener("click", event => event.stopPropagation());
      card.appendChild(link);
    });
  };

  decorate();
  new MutationObserver(decorate).observe(document.getElementById("folder-hub-grid") || document.body, {childList:true,subtree:true});
});