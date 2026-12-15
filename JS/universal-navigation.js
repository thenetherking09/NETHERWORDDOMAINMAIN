(() => {
  "use strict";

  const rooms = [
    { key:"nexus", label:"THRONE HALL", short:"NEXUS", href:"../HTML/index.html", icon:"♜" },
    { key:"map", label:"REALM MAP", short:"MAP", href:"../HTML/map.html", icon:"◈" },
    { key:"gallery", label:"FORBIDDEN ARCHIVE", short:"ARCHIVE", href:"../HTML/gallery.html", icon:"▧" },
    { key:"oracle", label:"SCRYING CHAMBER", short:"ORACLE", href:"../HTML/oracle.html", icon:"☽" },
    { key:"profile", label:"SOUL CHAMBER", short:"SOUL", href:"../HTML/profile.html", icon:"✥" },
    { key:"contact", label:"SUMMONING CHAMBER", short:"SUMMON", href:"../HTML/contact.html", icon:"✉" },
    { key:"admin", label:"EMPEROR CONTROL ROOM", short:"ADMIN", href:"../admin/admin.html", icon:"♛" }
  ];

  const contexts = {
    nexus: [["SCRYING CHAMBER","#portal-oracle","☽"],["FORBIDDEN ARCHIVE","#portal-archive","▧"],["SUMMONING CHAMBER","#portal-summon","✉"],["BLOOD PACT LEDGER","#blood-pact-ledger","✥"]],
    profile: [["GRIMOIRE","#panel-overview","✥"],["SAVED RELICS","#panel-relics","♢"],["COLLECTIONS","#panel-collections","▧"],["MEMBERSHIP","#panel-history","⌘"]],
    village: [["RETURN TO MAP","../HTML/map.html","◈"],["THRONE HALL","../HTML/index.html","♜"],["FORBIDDEN ARCHIVE","../HTML/gallery.html","▧"]],
    forest: [["RETURN TO MAP","../HTML/map.html","◈"],["ORACLE SANCTUM","../HTML/oracle.html","☽"],["SEALED SHRINE","../HTML/sealed-shrine.html","✦"]],
    shrine: [["RETURN TO MAP","../HTML/map.html","◈"],["BLACKTHORN FOREST","../HTML/blackthorn-forest.html","♣"],["ORACLE SANCTUM","../HTML/oracle.html","☽"]],
    gallery: [
      ["MAIN ARCHIVE","../HTML/gallery.html","▧"],
      ["OTM VAULT","../HTML/gallery-otm.html","Ⅰ"],
      ["CLEAVE VAULT","../HTML/gallery-cleave.html","Ⅱ"],
      ["TAPE VAULT","../HTML/gallery-tape.html","Ⅲ"]
    ],
    oracle: [
      ["ORACLE CHAT","#oracle-stage","☽"],
      ["STORY ARCHIVE","#portal-mode-select","📜"],
      ["VISION BOARD","#vision-board-modal","✦"],
      ["SAVED RELICS","#relics-sidebar","♢"]
    ],
    contact: [
      ["SUMMONING DESK","#summoning-desk","✉"],
      ["DECREE FORGE","#decree-forge","⚔"],
      ["MEDIA TRIBUTE","#media-tribute","◈"],
      ["TRANSMISSION STATUS","#transmission-terminal","⌁"]
    ],
    admin: [
      ["CONTROL ROOM","#control-room","♛"],
      ["GALLERY CONTROL","#gallery-control","▧"],
      ["REALM ANALYTICS","#realm-analytics","◈"],
      ["SOUL LEDGER","#soul-ledger","✥"],
      ["ATMOSPHERE","#atmosphere","☽"]
    ]
  };

  function currentRoom() {
    const path = location.pathname.toLowerCase();
    if (path.includes("village")) return "village";
    if (path.includes("blackthorn-forest")) return "forest";
    if (path.includes("sealed-shrine")) return "shrine";
    if (path.includes("gallery-otm")) return "gallery";
    if (path.includes("gallery-cleave")) return "gallery";
    if (path.includes("gallery-tape")) return "gallery";
    if (path.includes("gallery")) return "gallery";
    if (path.includes("oracle")) return "oracle";
    if (path.includes("profile")) return "profile";
    if (path.includes("contact")) return "contact";
    if (path.includes("map")) return "map";
    if (path.includes("admin")) return "admin";
    return "nexus";
  }

  function go(href) {
    if (!href || href === "#" || href.startsWith("#")) return;
    document.documentElement.classList.add("realm-page-leaving");
    window.setTimeout(() => { location.href = href; }, 120);
  }

  function scrollToTarget(selector) {
    const target = document.querySelector(selector);
    if (!target) return false;
    if (target.classList.contains("profile-panel")) {
      const key = target.id.replace("panel-","");
      document.querySelector(`[data-panel="${key}"]`)?.click();
    }
    if (target.hidden) target.hidden = false;
    target.scrollIntoView({ behavior:"smooth", block:"start" });
    target.classList.add("realm-nav-focus");
    window.setTimeout(() => target.classList.remove("realm-nav-focus"), 900);
    return true;
  }

  function build() {
    if (window.__NETHER_HUD_ACTIVE__) return;
    if (document.getElementById("universal-realm-navigation")) return;
    const here = currentRoom();
    const current = rooms.find(r => r.key === here) || rooms[0];
    const dock = document.createElement("nav");
    dock.id = "universal-realm-navigation";
    dock.setAttribute("aria-label", "Interactive Netherworld navigation");

    const links = rooms.map(room => {
      const active = room.key === here;
      return '<button type="button" class="realm-nav-room '+(active?'active':'')+'" data-room="'+room.key+'" title="'+room.label+'" aria-current="'+(active?'page':'false')+'"><span class="realm-nav-icon">'+room.icon+'</span><span class="realm-nav-label">'+room.short+'</span></button>';
    }).join("");

    const context = contexts[here] || [];
    const contextHtml = context.length ? '<div class="realm-nav-context" aria-label="Chambers within this room">'+context.map((item,i) =>
      '<button type="button" class="realm-nav-context-item" data-context-index="'+i+'"><span>'+item[2]+'</span>'+item[0]+'</button>'
    ).join("")+'</div>' : "";

    dock.innerHTML =
      '<div class="realm-nav-history">'+
        '<button type="button" id="realm-nav-back" class="realm-nav-control" title="Previous chamber or page">←</button>'+
        '<button type="button" id="realm-nav-forward" class="realm-nav-control" title="Next chamber or page">→</button>'+
      '</div>'+
      '<div class="realm-nav-current"><span>YOU STAND WITHIN</span><strong>'+current.label+'</strong>'+contextHtml+'</div>'+
      '<div class="realm-nav-rooms">'+links+'</div>'+
      '<button type="button" id="realm-nav-map" class="realm-nav-map" title="Open Living Cartography">◈ MAP</button>';

    document.body.appendChild(dock);

    dock.querySelector("#realm-nav-back").addEventListener("click", () => history.back());
    dock.querySelector("#realm-nav-forward").addEventListener("click", () => history.forward());
    dock.querySelector("#realm-nav-map").addEventListener("click", () => go("../HTML/map.html"));

    dock.querySelectorAll("[data-room]").forEach(button => {
      button.addEventListener("click", () => {
        const room = rooms.find(r => r.key === button.dataset.room);
        if (room && room.key !== here) go(room.href);
      });
    });

    dock.querySelectorAll("[data-context-index]").forEach(button => {
      const item = context[Number(button.dataset.contextIndex)];
      if (!item) return;
      button.addEventListener("click", () => {
        if (item[1].startsWith("#")) {
          scrollToTarget(item[1]);
        } else {
          go(item[1]);
        }
      });
    });

    window.addEventListener("popstate", () => document.documentElement.classList.remove("realm-page-leaving"));
    document.addEventListener("keydown", event => {
      const tag = document.activeElement?.tagName;
      if (["INPUT","TEXTAREA","SELECT"].includes(tag) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.shiftKey && event.key === "ArrowLeft") history.back();
      if (event.shiftKey && event.key === "ArrowRight") history.forward();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();