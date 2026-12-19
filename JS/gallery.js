import {
  GALLERY_VAULTS,
  VAULT_KEYS,
  normalizeVaultKey,
  getVaultMeta
} from "/lib/realm-rules.mjs";

document.addEventListener("DOMContentLoaded", () => {
  window.NetherWorldState?.discover("GALLERY WING");
  const occult = ["∆", "‡", "Ω", "⚚", "⊗", "ψ"];

  function decrypt(el) {
    if (!el) return;
    const finalStr = el.getAttribute("data-text");
    if (!finalStr) return;
    let iter = 0;
    const interval = setInterval(() => {
      el.innerText = finalStr.split("").map((char, idx) => {
        if (idx < iter) return finalStr[idx];
        if (char === " ") return " ";
        return occult[Math.floor(Math.random() * occult.length)];
      }).join("");
      if (iter >= finalStr.length) {
        clearInterval(interval);
        el.innerText = finalStr;
      }
      iter += 1 / 3;
    }, 35);
  }

  decrypt(document.getElementById("main-title"));

  function getVisitorKey() {
    try {
      let key = localStorage.getItem("nether-visitor-key");
      if (!key) {
        key = crypto.randomUUID();
        localStorage.setItem("nether-visitor-key", key);
      }
      return key;
    } catch {
      return "session-" + crypto.randomUUID();
    }
  }

  const visitorKey = getVisitorKey();

  function postEvent(eventType, extra = {}) {
    return fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType, visitorKey, ...extra }),
      keepalive: true
    }).catch(() => {});
  }

  let activeHighlight = "Otm";
  let vaultStats = [];
  let realmConfig = {};
  let currentVault = "Otm";
  let currentImages = [];
  let loadedCount = 0;
  let currentTheaterIndex = 0;
  let currentLoadSession = 0;
  let viewingMode = "clip";
  let loadingMore = false;
  let hasMoreImages = true;
  const GROUP_SIZE = 4;

  const folderContainer = document.getElementById("folder-hub-grid");
  const archiveContainer = document.getElementById("open-archive-container");
  const archiveGrid = document.getElementById("archive-grid");
  const searchBar = document.getElementById("archive-search");
  const currentFolderName = document.getElementById("current-folder-name");
  const galleryHeader = document.querySelector(".gallery-header");

  function getVaultStats(vault) {
    return vaultStats.find(item => item.vault === vault) || null;
  }

  function getClips(vault = currentVault) {
    return window.ArchiveClips?.[vault] || [];
  }

  function getPaths(vault) {
    return {
      gallery: `/gallery/${encodeURIComponent(vault)}`,
      clips: `/gallery/${encodeURIComponent(vault)}/Clips`
    };
  }

  function parseClipRange(filename) {
    const match = typeof filename === "string" ? filename.match(/^(\d+)-(\d+)/) : null;
    return match ? { filename, start: Number(match[1]), end: Number(match[2]) } : null;
  }

  function findClipForImage(imageNumber, vault = currentVault) {
    for (const filename of getClips(vault)) {
      const range = parseClipRange(filename);
      if (range && imageNumber >= range.start && imageNumber <= range.end) return range;
    }
    return null;
  }

  function getClipLabel(clip) {
    return clip ? `CLIP ${clip.start}–${clip.end}` : "NO CLIP";
  }

  function imageExists(src) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = src;
    });
  }

  async function discoverGroup(vault, startNumber) {
    const stats = getVaultStats(vault);
    const maxCount = Number(stats?.image_count || 0);
    if (!maxCount || startNumber > maxCount) return [];
    const { gallery } = getPaths(vault);
    const endNumber = Math.min(maxCount, startNumber + GROUP_SIZE - 1);
    const numbers = [];
    for (let n = startNumber; n <= endNumber; n += 1) numbers.push(n);

    const results = await Promise.all(numbers.map(async number => {
      const path = `${gallery}/${number}.jpg`;
      return (await imageExists(path)) ? { id: number, path } : null;
    }));
    return results.filter(Boolean);
  }

  async function loadNextGroup(vault = currentVault) {
    if (loadingMore || !hasMoreImages) return [];
    loadingMore = true;
    try {
      const group = await discoverGroup(vault, loadedCount + 1);
      if (!group.length) {
        hasMoreImages = false;
        return [];
      }
      const fresh = group.filter(item => !currentImages.some(existing => existing.id === item.id));
      currentImages.push(...fresh);
      currentImages.sort((a, b) => a.id - b.id);
      loadedCount = Math.max(loadedCount, ...currentImages.map(item => item.id));
      if (loadedCount >= Number(getVaultStats(vault)?.image_count || 0)) {
        hasMoreImages = false;
      }
      return fresh;
    } finally {
      loadingMore = false;
    }
  }

  async function ensureImageNumberLoaded(number) {
    if (!Number.isInteger(number) || number < 1) return false;
    if (currentImages.some(item => item.id === number)) return true;

    const stats = getVaultStats(currentVault);
    const imageCount = Number(stats?.image_count || 0);
    if (!imageCount || number > imageCount) return false;

    const { gallery } = getPaths(currentVault);
    const item = { id: number, path: `${gallery}/${number}.jpg` };
    const exists = await imageExists(item.path);
    if (!exists) return false;

    currentImages.push(item);
    currentImages.sort((a, b) => a.id - b.id);
    appendGridItem(item);
    return true;
  }

  async function loadConfig() {
    try {
      const response = await fetch("/api/config", { cache: "no-store" });
      if (!response.ok) return {};
      const data = await response.json();
      activeHighlight = normalizeVaultKey(data.activeHighlightFolder) || "Otm";
      realmConfig = data;
      return data;
    } catch {
      return {};
    }
  }

  function renderGalleryHallOfFame(config) {
    const grid = document.getElementById("gallery-hall-of-fame-grid");
    if (!grid) return;

    const selections = Array.isArray(config?.hallOfFame) ? config.hallOfFame : [];
    grid.replaceChildren();

    const validSelections = selections.filter(item =>
      VAULT_KEYS.includes(item?.vault) &&
      Number.isInteger(Number(item?.imageNumber)) &&
      Number(item.imageNumber) > 0
    );

    if (!validSelections.length) {
      const empty = document.createElement("p");
      empty.className = "gallery-fame-empty";
      empty.textContent = "NO WORKS HAVE BEEN SELECTED FOR THE HALL OF FAME YET.";
      grid.appendChild(empty);
      return;
    }

    validSelections.forEach(item => {
      const vault = item.vault;
      const imageNumber = Number(item.imageNumber);
      const card = document.createElement("a");
      card.className = "gallery-fame-card interactive";
      if (!grid.children.length) card.classList.add("is-featured");
      card.dataset.rank = String(grid.children.length + 1);
      card.href = `/HTML/gallery.html?vault=${encodeURIComponent(vault)}&image=${imageNumber}`;
      card.setAttribute("aria-label", `Open Hall of Fame work: ${vault} plate ${imageNumber}`);

      const image = document.createElement("img");
      image.src = `/gallery/${encodeURIComponent(vault)}/${imageNumber}.jpg`;
      image.alt = `${vault} Plate ${imageNumber}`;
      image.loading = "lazy";
      image.onerror = () => card.remove();

      const seal = document.createElement("span");
      seal.className = "gallery-fame-seal";
      seal.textContent = "ROYAL SELECTION";

      const label = document.createElement("span");
      label.className = "gallery-fame-label";
      label.textContent = `${vault.toUpperCase()} // PLATE #${imageNumber}`;

      card.append(image, seal, label);
      grid.appendChild(card);
    });
  }

  function renderFeaturedCollections(config) {
    const section = document.getElementById("featured-collections-section");
    const grid = document.getElementById("featured-collections-grid");
    const collections = Array.isArray(config?.featuredCollections) ? config.featuredCollections : [];
    if (!section || !grid) return;
    grid.replaceChildren();
    if (!collections.length) { section.hidden = true; return; }
    section.hidden = false;
    collections.forEach(collection => {
      const card = document.createElement("article");
      card.className = "featured-collection-card";
      const title = document.createElement("h3");
      title.textContent = collection.title || "Featured Works";
      const description = document.createElement("p");
      description.textContent = collection.description || "";
      const media = document.createElement("div");
      media.className = "featured-collection-items";
      (Array.isArray(collection.items) ? collection.items : []).forEach(item => {
        if (!VAULT_KEYS.includes(item?.vault)) return;
        const tile = document.createElement("div");
        tile.className = "featured-collection-item";
        if (item.type === "image" && Number.isInteger(Number(item.imageNumber)) && Number(item.imageNumber) > 0) {
          const link = document.createElement("a");
          link.href = "/HTML/gallery.html?vault=" + encodeURIComponent(item.vault) + "&image=" + Number(item.imageNumber);
          const image = document.createElement("img");
          image.src = "/gallery/" + encodeURIComponent(item.vault) + "/" + Number(item.imageNumber) + ".jpg";
          image.alt = item.vault + " plate " + item.imageNumber;
          image.loading = "lazy";
          image.onerror = () => tile.remove();
          const label = document.createElement("span");
          label.textContent = item.vault.toUpperCase() + " // #" + item.imageNumber;
          link.append(image, label);
          tile.append(link);
        } else if (item.type === "clip" && typeof item.filename === "string") {
          const video = document.createElement("video");
          video.src = "/gallery/" + encodeURIComponent(item.vault) + "/Clips/" + encodeURIComponent(item.filename);
          video.controls = true;
          video.preload = "metadata";
          video.playsInline = true;
          const label = document.createElement("span");
          label.textContent = item.vault.toUpperCase() + " // CLIP";
          tile.append(video, label);
        }
        media.append(tile);
      });
      card.append(title);
      if (description.textContent) card.append(description);
      card.append(media);
      grid.append(card);
    });
  }

  async function loadStats() {
    try {
      const response = await fetch("/api/stats", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      vaultStats = Array.isArray(data.vaults) ? data.vaults : [];
    } catch {}
  }

  function renderFolderHub() {
    if (!folderContainer) return;
    folderContainer.replaceChildren();

    GALLERY_VAULTS.forEach(vaultMeta => {
      const vault = vaultMeta.key;
      const stats = getVaultStats(vault);
      const imageCount = Number(stats?.image_count || 0);
      const clipCount = Number(stats?.clip_count || 0);

      const card = document.createElement("button");
      card.type = "button";
      card.className = "folder-card interactive";
      card.dataset.vault = vault;
      card.style.setProperty("--vault-color", vaultMeta.color);
      card.style.setProperty("--vault-accent", vaultMeta.accent);
      card.style.borderColor = vaultMeta.color;
      if (vault === activeHighlight) card.classList.add("realm-highlight");

      const badgeRow = document.createElement("div");
      badgeRow.className = "folder-corridor-head";
      badgeRow.innerHTML = `<span class="folder-numeral" style="background:${vaultMeta.color};color:#fff;">CORRIDOR ${vaultMeta.numeral}</span><span class="folder-status-tag" style="color:${vaultMeta.accent};">${imageCount > 0 ? "ACTIVE VAULT" : "OPEN · AWAITING MEDIA"}</span>`;

      const title = document.createElement("h2");
      title.className = "folder-title";
      title.style.color = vaultMeta.accent;
      title.textContent = vaultMeta.label;

      const tagline = document.createElement("p");
      tagline.className = "folder-tagline";
      tagline.textContent = vaultMeta.tagline;

      const preview = document.createElement("div");
      preview.className = "preview-grid";
      if (imageCount > 0) {
        [1, 2, 3, 4].slice(0, Math.min(4, imageCount)).forEach(number => {
          const wrap = document.createElement("div");
          wrap.className = "preview-img-container";
          const img = document.createElement("img");
          img.src = `/gallery/${encodeURIComponent(vault)}/${number}.jpg`;
          img.loading = "lazy";
          img.alt = `${vaultMeta.label} plate ${number}`;
          wrap.appendChild(img);
          preview.appendChild(wrap);
        });
      } else {
        preview.classList.add("is-awaiting");
        const chamberEmblem = document.createElement("div");
        chamberEmblem.className = "vault-awaiting-emblem";
        chamberEmblem.style.borderColor = vaultMeta.color;
        chamberEmblem.innerHTML = `<span class="awaiting-numeral" style="color:${vaultMeta.accent};">${vaultMeta.numeral}</span><small>${vault === "HallOfFame" ? "ROYAL EXHIBITION" : `UPLOAD TO /gallery/${vault}/`}</small>`;
        preview.appendChild(chamberEmblem);
      }

      const meta = document.createElement("div");
      meta.className = "folder-meta";
      meta.textContent = `${imageCount.toLocaleString()} PLATES · ${clipCount.toLocaleString()} CLIPS`;

      card.append(badgeRow, title, tagline, preview, meta);
      card.addEventListener("click", () => openArchive(vault));
      folderContainer.appendChild(card);
    });
  }

  async function openArchive(vaultInput) {
    const normalized = normalizeVaultKey(vaultInput) || "Otm";
    const meta = getVaultMeta(normalized);
    currentVault = meta.key;
    currentLoadSession++;
    const session = currentLoadSession;
    currentImages = [];
    loadedCount = 0;
    hasMoreImages = true;

    currentFolderName.textContent = `CORRIDOR ${meta.numeral} · ${meta.label}`;
    currentFolderName.style.color = meta.accent;
    window.__GALLERY_CURRENT_VAULT__ = currentVault;
    const vault3dBtn = document.getElementById("enter-3d-vault-btn");
    if (vault3dBtn) vault3dBtn.dataset.vault = currentVault;
    const toolbar = document.querySelector(".archive-toolbar");
    if (toolbar) toolbar.style.borderColor = meta.color;

    folderContainer?.classList.add("hidden");
    archiveContainer?.classList.remove("hidden");
    galleryHeader?.classList.add("hidden");
    if (searchBar) searchBar.value = "";
    archiveGrid?.classList.remove("is-searching");
    archiveGrid?.replaceChildren();

    postEvent("gallery_open", { vault: currentVault });
    window.NetherWorldState?.event("gallery_vault_entered", { vault: currentVault });

    if (currentVault === "HallOfFame") {
      const selections = Array.isArray(realmConfig?.hallOfFame) ? realmConfig.hallOfFame : [];
      if (!selections.length) {
        const empty = document.createElement("div");
        empty.className = "vault-empty-chamber";
        empty.style.borderColor = meta.color;
        empty.innerHTML = `<h3 style="color:${meta.accent}">CORRIDOR X · HALL OF FAME</h3><p>This sovereign corridor showcases the Emperor's immortal selections alongside any plates placed in <code>/gallery/HallOfFame/</code>.</p>`;
        archiveGrid?.replaceChildren(empty);
        return;
      }
      selections.forEach(sel => {
        const v = normalizeVaultKey(sel.vault);
        const num = Number(sel.imageNumber);
        if (!v || !Number.isInteger(num) || num < 1) return;
        const item = { id: num, path: `/gallery/${encodeURIComponent(v)}/${num}.jpg` };
        currentImages.push(item);
        appendGridItem(item);
      });
      return;
    }

    const stats = getVaultStats(currentVault);
    const imageCount = Number(stats?.image_count || 0);
    if (imageCount === 0) {
      const empty = document.createElement("div");
      empty.className = "vault-empty-chamber";
      empty.style.borderColor = meta.color;
      empty.innerHTML = `
        <span class="folder-numeral" style="background:${meta.color};color:#fff;">CORRIDOR ${meta.numeral} · ${meta.label}</span>
        <h3 style="color:${meta.accent};margin:12px 0 8px;">${meta.tagline}</h3>
        <p>This atmospheric vault corridor is open and ready. Upload numbered plates (<code>1.jpg</code>, <code>2.jpg</code>, ...) to <code>gallery/${currentVault}/</code> and clips to <code>gallery/${currentVault}/Clips/</code> in GitHub, and they will appear automatically.</p>
      `;
      archiveGrid?.replaceChildren(empty);
      return;
    }

    const group = await loadNextGroup(currentVault);
    if (session !== currentLoadSession) return;
    if (!group.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.style.gridColumn = "1 / -1";
      empty.textContent = "NO ARCHIVE IMAGES FOUND IN THIS SEAL.";
      archiveGrid?.replaceChildren(empty);
      return;
    }
    appendGridGroup(group, session);
  }

  document.getElementById("close-archive")?.addEventListener("click", () => {
    currentLoadSession++;
    archiveContainer?.classList.add("hidden");
    folderContainer?.classList.remove("hidden");
    galleryHeader?.classList.remove("hidden");
    archiveGrid?.replaceChildren();
    currentImages = [];
    loadedCount = 0;
    hasMoreImages = true;
  });

  function appendGridItem(imgObj) {
    if (!archiveGrid || !imgObj) return;
    if (archiveGrid.querySelector(`.archive-item[data-id="${imgObj.id}"]`)) return;

    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const img = entry.target.querySelector("img[data-src]");
        if (img) {
          img.src = img.dataset.src;
          img.onload = () => entry.target.classList.add("loaded");
          img.onerror = () => {
            entry.target.classList.add("load-error");
            img.alt = `Plate ${imgObj.id} unavailable`;
            img.removeAttribute("data-src");
          };
          img.removeAttribute("data-src");
        }
        obs.unobserve(entry.target);
      });
    }, { rootMargin: "250px" });

    const item = document.createElement("div");
    item.className = "archive-item interactive";
    item.dataset.id = String(imgObj.id);

    const img = document.createElement("img");
    img.dataset.src = imgObj.path;
    img.alt = `Plate ${imgObj.id}`;

    const tag = document.createElement("div");
    tag.className = "item-id-tag";
    tag.textContent = `ID: ${imgObj.id}`;

    item.append(img, tag);
    item.addEventListener("click", () => {
      const index = currentImages.findIndex(entry => entry.id === imgObj.id);
      if (index >= 0) {
        postEvent("gallery_click", { vault: currentVault, imageNumber: imgObj.id });
        openTheater(index);
      }
    });
    archiveGrid.appendChild(item);
    observer.observe(item);
  }

  function appendGridGroup(group, session = currentLoadSession) {
    if (!archiveGrid || !group.length) return;
    group.forEach(appendGridItem);

    const sentinel = document.createElement("div");
    sentinel.style.gridColumn = "1 / -1";
    sentinel.style.height = "30px";
    archiveGrid.appendChild(sentinel);

    const loadObserver = new IntersectionObserver(async entries => {
      if (!entries[0].isIntersecting) return;
      loadObserver.disconnect();
      sentinel.remove();
      const nextGroup = await loadNextGroup(currentVault);
      if (session !== currentLoadSession) return;
      if (nextGroup.length) {
        appendGridGroup(nextGroup, session);
      } else if (archiveGrid && !archiveGrid.querySelector(".archive-end-state")) {
        const end = document.createElement("p");
        end.className = "empty-state archive-end-state";
        end.style.gridColumn = "1 / -1";
        end.textContent = "THE END OF THIS ARCHIVE HAS BEEN REACHED.";
        archiveGrid.appendChild(end);
      }
    }, { rootMargin: "500px" });
    loadObserver.observe(sentinel);
  }

  let searchTimer = null;
  searchBar?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      const term = searchBar.value.trim();
      if (!term) {
        archiveGrid?.classList.remove("is-searching");
        document.querySelectorAll(".archive-item").forEach(item => item.classList.remove("search-match"));
        document.getElementById("archive-search-empty")?.remove();
        return;
      }

      const number = Number(term);
      if (Number.isInteger(number) && number > 0) {
        await ensureImageNumberLoaded(number);
      }

      archiveGrid?.classList.add("is-searching");
      const items = [...document.querySelectorAll(".archive-item")];
      let matches = 0;
      items.forEach(item => {
        const match = item.dataset.id === term;
        item.classList.toggle("search-match", match);
        if (match) matches++;
      });
      document.getElementById("archive-search-empty")?.remove();
      if (!matches && archiveGrid) {
        const note = document.createElement("p");
        note.id = "archive-search-empty";
        note.className = "empty-state";
        note.style.gridColumn = "1 / -1";
        note.textContent = "NO PLATE MATCHES THAT SEAL.";
        archiveGrid.appendChild(note);
      }
    }, 120);
  });

  const curseBar = null; // Curse-scan gameplay was retired; the gallery is a curated archive.
  if (curseBar && !document.getElementById("curse-scan-btn")) {
    const b = document.createElement("button");
    b.id = "curse-scan-btn";
    b.className = "interactive";
    b.type = "button";
    b.textContent = "CURSE SCAN";
    const result = document.createElement("div");
    result.id = "curse-scan-result";
    result.style.cssText = "margin-top:8px;color:#bca7d8;font:.6rem/1.5 monospace;";
    curseBar.append(b, result);
    b.addEventListener("click", () => {
      const img = document.getElementById("theater-image");
      const video = document.getElementById("theater-video");
      const name = document.getElementById("meta-name")?.textContent || "UNKNOWN ARCHIVE WORK";
      const source = name + (img?.src || "") + (video?.src || "");
      let hash = 0;
      for (let i = 0; i < source.length; i++) hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
      const omens = [
        "NO ACTIVE CURSE DETECTED — residue only.",
        "ARCHIVE ANOMALY DETECTED — visual residue remains on this work.",
        "HIGH OMEN — archive signature is unstable. Handle with caution.",
        "SEALED MEMORY — this work carries a dormant Netherworld echo."
      ];
      const omen = omens[hash % omens.length];
      result.textContent = "☠ " + omen;
      window.NetherWorldState?.event("curse_scan", { relic: name, omen });
    });
  }

  const theaterModal = document.getElementById("theater-modal");
  const theaterImg = document.getElementById("theater-image");
  const theaterVideo = document.getElementById("theater-video");
  const metaName = document.getElementById("meta-name");
  const metaClipLabel = document.getElementById("meta-clip-label");
  const assocGrid = document.getElementById("associated-images-grid");

  function openTheater(index) {
    currentTheaterIndex = index;
    viewingMode = "clip";
    updateTheaterView();
    theaterModal?.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function updateTheaterView() {
    const imgObj = currentImages[currentTheaterIndex];
    if (!imgObj || !theaterImg || !theaterVideo) return;

    const clip = findClipForImage(imgObj.id);
    const { clips } = getPaths(currentVault);
    metaName.textContent = `${currentVault.toUpperCase()} PLATE // ${imgObj.id}`;
    metaClipLabel.textContent = getClipLabel(clip);

    if (viewingMode === "clip" && clip) {
      theaterVideo.classList.remove("hidden");
      theaterImg.classList.add("hidden");
      theaterVideo.src = `${clips}/${encodeURIComponent(clip.filename)}`;
      theaterVideo.load();
      theaterVideo.muted = true;
      theaterVideo.playsInline = true;
      theaterVideo.play().catch(() => {});
      postEvent("clip_play", { vault: currentVault, imageNumber: imgObj.id, clipRange: `${clip.start}-${clip.end}` });
    } else {
      theaterVideo.pause();
      theaterVideo.classList.add("hidden");
      theaterImg.classList.remove("hidden");
      theaterImg.src = imgObj.path;
      postEvent("image_view", { vault: currentVault, imageNumber: imgObj.id, clipRange: clip ? `${clip.start}-${clip.end}` : "" });
    }

    fetch("/api/member-library", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "record_activity",
        event: "viewed",
        itemType: "image",
        itemKey: currentVault + ":" + imgObj.id,
        payload: { vault: currentVault, imageNumber: imgObj.id }
      })
    }).catch(() => {});

    assocGrid?.replaceChildren();
    if (!clip || !assocGrid) return;

    const clipThumb = document.createElement("video");
    clipThumb.src = `${clips}/${encodeURIComponent(clip.filename)}`;
    clipThumb.className = "assoc-clip-thumb interactive";
    clipThumb.muted = true;
    clipThumb.playsInline = true;
    clipThumb.preload = "metadata";
    clipThumb.classList.toggle("active", viewingMode === "clip");
    clipThumb.addEventListener("click", () => { viewingMode = "clip"; updateTheaterView(); });
    assocGrid.appendChild(clipThumb);

    for (let i = clip.start; i <= clip.end; i++) {
      const found = currentImages.find(item => item.id === i);
      if (!found) continue;
      const thumb = document.createElement("img");
      thumb.src = found.path;
      thumb.className = "assoc-thumb interactive";
      thumb.classList.toggle("active", viewingMode === "image" && i === imgObj.id);
      thumb.addEventListener("click", () => {
        const idx = currentImages.findIndex(item => item.id === i);
        if (idx >= 0) {
          currentTheaterIndex = idx;
          viewingMode = "image";
          updateTheaterView();
        }
      });
      assocGrid.appendChild(thumb);
    }
  }

  function closeTheater() {
    theaterVideo?.pause();
    if (theaterVideo) theaterVideo.removeAttribute("src");
    theaterModal?.classList.add("hidden");
    document.body.style.overflow = "";
  }

  document.getElementById("theater-close")?.addEventListener("click", closeTheater);
  document.getElementById("theater-overlay")?.addEventListener("click", closeTheater);
  document.getElementById("theater-next")?.addEventListener("click", () => {
    if (currentTheaterIndex < currentImages.length - 1) {
      currentTheaterIndex++;
      viewingMode = "clip";
      updateTheaterView();
    }
  });
  document.getElementById("theater-prev")?.addEventListener("click", () => {
    if (currentTheaterIndex > 0) {
      currentTheaterIndex--;
      viewingMode = "clip";
      updateTheaterView();
    }
  });

  document.addEventListener("keydown", e => {
    if (theaterModal?.classList.contains("hidden")) return;
    if (e.key === "ArrowRight") document.getElementById("theater-next")?.click();
    if (e.key === "ArrowLeft") document.getElementById("theater-prev")?.click();
    if (e.key === "Escape") closeTheater();
  });

  document.getElementById("bind-soul-btn")?.addEventListener("click", async () => {
    const imgObj = currentImages[currentTheaterIndex];
    if (!imgObj) return;
    const btn = document.getElementById("bind-soul-btn");
    btn.disabled = true;
    btn.textContent = "SAVING...";
    const itemKey = currentVault + ":" + imgObj.id;
    try {
      const response = await fetch("/api/member-library", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          itemType: "image",
          itemKey,
          payload: { vault: currentVault, imageNumber: imgObj.id }
        })
      });
      if (response.ok) {
        postEvent("gallery_item_saved", { vault: currentVault, imageNumber: imgObj.id });
        btn.textContent = "SAVED TO COLLECTION";
      } else if (response.status === 401) {
        let boundSouls;
        try { boundSouls = JSON.parse(localStorage.getItem("grimoire-souls")) || []; } catch { boundSouls = []; }
        if (!boundSouls.includes(imgObj.path)) {
          boundSouls.push(imgObj.path);
          localStorage.setItem("grimoire-souls", JSON.stringify(boundSouls));
        }
        btn.textContent = "SAVED ON THIS DEVICE";
        renderGrimoire();
      } else {
        throw new Error("Bind failed");
      }
    } catch {
      btn.textContent = "SAVE FAILED";
    } finally {
      btn.disabled = false;
      setTimeout(() => { btn.textContent = "SAVE IMAGE"; }, 2600);
    }
  });

  document.getElementById("bind-clip-btn")?.addEventListener("click", async () => {
    const imgObj = currentImages[currentTheaterIndex];
    const clip = imgObj ? findClipForImage(imgObj.id) : null;
    const btn = document.getElementById("bind-clip-btn");
    if (!imgObj || !clip) {
      btn.textContent = "NO ASSOCIATED CLIP";
      setTimeout(() => { btn.textContent = "SAVE CLIP"; }, 1800);
      return;
    }
    btn.disabled = true;
    btn.textContent = "BINDING CLIP...";
    const itemKey = currentVault + ":" + clip.filename;
    try {
      const response = await fetch("/api/member-library", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          itemType: "clip",
          itemKey,
          payload: { vault: currentVault, filename: clip.filename }
        })
      });
      if (response.ok) btn.textContent = "CLIP SAVED TO COLLECTION";
      else btn.textContent = "SIGN IN TO SYNC CLIP";
    } catch {
      btn.textContent = "SAVE FAILED";
    } finally {
      btn.disabled = false;
      setTimeout(() => { btn.textContent = "SAVE CLIP"; }, 2600);
    }
  });

  document.getElementById("send-telegram-btn")?.addEventListener("click", async () => {
    const btn = document.getElementById("send-telegram-btn");
    const imgObj = currentImages[currentTheaterIndex];
    if (!imgObj) return;
    btn.textContent = "TRANSMITTING...";
    btn.disabled = true;
    try {
      const clip = findClipForImage(imgObj.id);
      const signet = localStorage.getItem("user-signet") || "Unknown Member";
      const caption = `[User: ${signet.toUpperCase()}]\n\nSeal: ${currentVault.toUpperCase()}\nPlate Artifact: #${imgObj.id}\nClip Range: ${getClipLabel(clip)}`;
      const apiRes = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "gallery_share", user: signet, details: caption })
      });
      if (!apiRes.ok) throw new Error("Transmission failed");
      btn.textContent = "SENT TO REALM";
    } catch {
      btn.textContent = "FAILED";
    } finally {
      setTimeout(() => { btn.textContent = "SEND TO TELEGRAM"; btn.disabled = false; }, 2600);
    }
  });

  renderGrimoire();

  (async () => {
    const [config] = await Promise.all([loadConfig(), loadStats()]);
    renderGalleryHallOfFame(config);
    renderFeaturedCollections(config);
    renderFolderHub();

    const params = new URLSearchParams(window.location.search);
    const slugSegment = location.pathname.replace(/^\/+|\/+$/g, "").split("/").pop();
    const requestedVault = normalizeVaultKey(
      params.get("vault") ||
      document.body.dataset.dedicatedVault ||
      (location.pathname.includes("/gallery/") ? slugSegment : "")
    );
    const requestedImage = Number(params.get("image"));

    window.__GALLERY_OPEN_PLATE__ = async (vaultInput, plateNumber) => {
      const targetVault = normalizeVaultKey(vaultInput) || "Otm";
      const targetNum = Number(plateNumber);
      await openArchive(targetVault);
      if (Number.isInteger(targetNum) && targetNum > 0) {
        const clip = findClipForImage(targetNum, targetVault);
        const numbers = clip
          ? Array.from({ length: clip.end - clip.start + 1 }, (_, offset) => clip.start + offset)
          : [targetNum];
        for (const num of numbers) await ensureImageNumberLoaded(num);
        const idx = currentImages.findIndex(item => item.id === targetNum);
        if (idx >= 0) openTheater(idx);
      }
    };

    if (requestedVault) {
      await openArchive(requestedVault);
      if (Number.isInteger(requestedImage) && requestedImage > 0) {
        const requestedClip = findClipForImage(requestedImage, requestedVault);
        const numbersToLoad = requestedClip
          ? Array.from({ length: requestedClip.end - requestedClip.start + 1 }, (_, offset) => requestedClip.start + offset)
          : [requestedImage];
        for (const number of numbersToLoad) await ensureImageNumberLoaded(number);
        const index = currentImages.findIndex(item => item.id === requestedImage);
        if (index >= 0) openTheater(index);
      }
    }
  })();
});

async function renderGrimoire() {
  const grid = document.getElementById("grimoire-grid");
  const countEl = document.getElementById("soul-count");
  if (!grid) return;
  let items = [];
  let totalSavedCount = null;
  try {
    let authed = Boolean(window.NetherWorldIdentity);
    if (!authed && document.documentElement.dataset.netherIdentity !== "unbound") {
      const idRes = await fetch("/api/identity", { credentials: "same-origin", cache: "no-store" });
      if (idRes.ok) {
        const idData = await idRes.json();
        authed = Boolean(idData?.authenticated);
      }
    }
    if (authed) {
      const response = await fetch("/api/member-library", { credentials: "same-origin", cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        items = (data.savedItems || []).filter(item => item.item_type === "image" && VAULT_KEYS.includes(item.payload?.vault));
        totalSavedCount = items.length;
      } else {
        items = (JSON.parse(localStorage.getItem("grimoire-souls")) || []).map(path => ({ payload: { path } }));
      }
    } else {
      items = (JSON.parse(localStorage.getItem("grimoire-souls")) || []).map(path => ({ payload: { path } }));
    }
  } catch {
    try { items = (JSON.parse(localStorage.getItem("grimoire-souls")) || []).map(path => ({ payload: { path } })); } catch { items = []; }
  }
  if (countEl) countEl.textContent = String(totalSavedCount ?? items.length);
  grid.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.style.cssText = "color:#666;font-size:0.8rem;grid-column:1/-1;";
    empty.textContent = "No souls bound yet.";
    grid.appendChild(empty);
    return;
  }
  items.forEach((item, idx) => {
    const wrap = document.createElement("div");
    const label = document.createElement("div");
    label.style.cssText = "font-size:0.7rem;color:var(--accent-gold);";
    const payload = item.payload || {};
    label.textContent = item.item_key || ("SOUL " + (idx + 1));
    const img = document.createElement("img");
    img.src = payload.vault && payload.imageNumber ? "/gallery/" + encodeURIComponent(payload.vault) + "/" + Number(payload.imageNumber) + ".jpg" : payload.path || "";
    img.alt = "Gallery archive work " + (idx + 1);
    img.style.cssText = "width:100%;aspect-ratio:4/5;object-fit:cover;border:1px solid var(--blood-red);";
    wrap.append(label, img);
    grid.appendChild(wrap);
  });
}
