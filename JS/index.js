document.addEventListener("DOMContentLoaded", async () => {
    let galleryPortalClips = [];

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

    function getStoredValue(key, fallback = null) {
        try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
    }

    function setStoredValue(key, value) {
        try { localStorage.setItem(key, value); } catch {}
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

    postEvent("visit");

    const timeGreeting = document.getElementById("time-greeting");
    if (timeGreeting) {
        const hour = new Date().getHours();
        if (hour >= 2 && hour < 6) {
            timeGreeting.innerText = "THE WEEPING HOUR IS UPON US.";
        } else if (hour >= 6 && hour < 18) {
            timeGreeting.innerText = "THE ARCHIVES LIE DORMANT IN DAYLIGHT.";
        } else {
            timeGreeting.innerText = "THE NETHER REALM AWAKENS.";
        }
    }

    const whispers = [
        "The Oracle favors those with high Willpower...",
        "Someone just bound their soul from the East...",
        "Listen closely to the ambient drone...",
        "Do not look behind you in the dark...",
        "The Netherking sees all transgressions."
    ];

    let soulCount = Number(getStoredValue("nether-souls-count", "666") || 666);
    soulCount += 1;
    setStoredValue("nether-souls-count", String(soulCount));

    const whisperEl = document.getElementById("cryptic-whispers");
    if (whisperEl) {
        const updateWhisper = () => {
            const randomWhisper = whispers[Math.floor(Math.random() * whispers.length)];
            whisperEl.style.opacity = 0;
            setTimeout(() => {
                whisperEl.innerHTML = `${randomWhisper}<br><br><strong>SOULS BOUND:</strong> ${soulCount}`;
                whisperEl.style.opacity = 1;
            }, 400);
        };
        updateWhisper();
        setInterval(updateWhisper, 8000);
    }

    const ledgerStream = document.getElementById("ledger-stream");
    if (ledgerStream) {
        const savedSouls = window.NetherStorage.getJSON("grimoire-souls", []);
        ledgerStream.replaceChildren();
        if (!savedSouls.length) {
            const empty = document.createElement("div");
            empty.className = "ledger-entry";
            empty.textContent = "No souls recorded yet in the ledger.";
            ledgerStream.appendChild(empty);
        } else {
            savedSouls.slice(0, 5).forEach((path, idx) => {
                const entry = document.createElement("div");
                entry.className = "ledger-entry";
                entry.innerHTML = `<span class="soul-name">SOUL #${idx + 1}</span> <span>Bound to Grimoire</span>`;
                ledgerStream.appendChild(entry);
            });
        }
    }

    async function loadRealmStats() {
        try {
            const response = await fetch("/api/stats", { cache: "no-store" });
            if (!response.ok) return;
            const stats = await response.json();
            const visitors = document.getElementById("stat-visitors");
            const images = document.getElementById("stat-images");
            const clips = document.getElementById("stat-clips");
            if (visitors) visitors.textContent = Number(stats.visitors || 0).toLocaleString();
            if (images) images.textContent = Number(stats.images || 0).toLocaleString();
            if (clips) clips.textContent = Number(stats.clips || 0).toLocaleString();
        } catch {}
    }
    loadRealmStats();

    async function loadRealmConfig() {
        try {
            const response = await fetch("/api/config", { cache: "no-store" });
            if (!response.ok) return {};
            const config = await response.json();
            galleryPortalClips = Array.isArray(config.galleryPortalClips) ? config.galleryPortalClips : [];
            return config;
        } catch {
            return {};
        }
    }

    const archivePortal = document.getElementById("portal-archive");
    const occult = ["∆", "‡", "Ω", "⚚", "⊗", "ψ"];

    function decrypt(el, targetEl) {
        if (!el || !targetEl) return;
        const finalStr = el.getAttribute("data-text");
        if (!finalStr) return;
        let iter = 0;
        const interval = setInterval(() => {
            targetEl.innerText = finalStr.split("").map((char, idx) => {
                if (idx < iter) return finalStr[idx];
                if (char === " ") return " ";
                return occult[Math.floor(Math.random() * occult.length)];
            }).join("");
            if (iter >= finalStr.length) clearInterval(interval);
            iter += 1 / 3;
        }, 35);
    }

    const mainTitle = document.getElementById("main-title");
    if (mainTitle) decrypt(mainTitle, mainTitle);

    document.querySelectorAll(".portal-card").forEach((card) => {
        card.addEventListener("mouseenter", () => {
            const text = card.querySelector(".portal-text");
            decrypt(card, text);
        });
    });

    const signetDisplay = document.getElementById("signet-display");
    const nameModal = document.getElementById("name-modal");

    signetDisplay?.addEventListener("click", async () => {
        try {
            const response = await fetch("/api/members", { credentials: "same-origin", cache: "no-store" });
            if (response.ok) {
                const data = await response.json();
                if (data.authenticated && data.member) {
                    window.location.href = "../HTML/profile.html";
                    return;
                }
            }
        } catch {}
        openAccountModal(false);
    });

    const nameInput = document.getElementById("name-input");
    const recoveryInput = document.getElementById("recovery-key-input");
    const submitNameBtn = document.getElementById("submit-name-btn");
    const accountTitle = document.getElementById("account-modal-title");
    const accountHelp = document.getElementById("account-modal-help");
    const accountStatus = document.getElementById("account-status");
    const toggleRecoveryBtn = document.getElementById("toggle-recovery-mode");
    const recoveryPanel = document.getElementById("recovery-key-panel");
    const recoveryDisplay = document.getElementById("recovery-key-display");
    const copyRecoveryBtn = document.getElementById("copy-recovery-key");
    const finishAccountBtn = document.getElementById("finish-account-setup");
    let recoveryMode = false;
    const storedSignet = getStoredValue("user-signet");

    function setAccountMode(restore) {
        recoveryMode = restore;
        if (accountTitle) accountTitle.textContent = restore ? "RESTORE THY SOUL" : "IDENTIFY THYSELF";
        if (accountHelp) accountHelp.textContent = restore
            ? "Enter your signet and its private recovery key to restore your Soul Profile."
            : "Choose your signet. A private recovery key will be generated for your Soul Profile.";
        if (recoveryInput) {
            recoveryInput.hidden = !restore;
            recoveryInput.required = restore;
            if (!restore) recoveryInput.value = "";
        }
        if (submitNameBtn) submitNameBtn.textContent = restore ? "RESTORE PROFILE" : "BIND SOUL";
        if (toggleRecoveryBtn) toggleRecoveryBtn.textContent = restore ? "CREATE A NEW SIGNET" : "RESTORE AN EXISTING SIGNET";
        if (recoveryPanel) recoveryPanel.hidden = true;
        if (submitNameBtn) submitNameBtn.hidden = false;
        if (toggleRecoveryBtn) toggleRecoveryBtn.hidden = false;
        if (accountStatus) accountStatus.textContent = "";
    }

    function openAccountModal(restore = false) {
        if (!nameModal) return;
        setAccountMode(restore);
        nameModal.style.display = "flex";
        nameInput?.focus();
    }

    async function verifyMemberSession() {
        try {
            const response = await fetch("/api/members", { cache: "no-store", credentials: "same-origin" });
            if (!response.ok) return false;
            const data = await response.json();
            if (!data.authenticated || !data.member) return false;
            setStoredValue("user-signet", data.member.signet);
            if (signetDisplay) signetDisplay.textContent = `THE ARCHIVE RECOGNIZES: ${data.member.signet.toUpperCase()}`;
            return true;
        } catch {
            return false;
        }
    }

    if (storedSignet) {
        if (signetDisplay) signetDisplay.textContent = `THE ARCHIVE RECOGNIZES: ${storedSignet.toUpperCase()}`;
        if (!await verifyMemberSession()) {
            if (nameInput) nameInput.value = storedSignet;
            openAccountModal(false);
            if (accountStatus) accountStatus.textContent = "Your previous session has expired. If this older signet has no recovery key yet, you can claim it now; otherwise switch to restore.";
        }
    } else if (nameModal) {
        openAccountModal(false);
    }

    toggleRecoveryBtn?.addEventListener("click", () => setAccountMode(!recoveryMode));

    submitNameBtn?.addEventListener("click", async () => {
        const signet = nameInput?.value.trim() || "";
        const recoveryKey = recoveryInput?.value.trim() || "";
        if (!signet || signet.length > 100) {
            if (accountStatus) accountStatus.textContent = "Enter a signet of 1–100 characters.";
            return;
        }
        if (recoveryMode && !recoveryKey) {
            if (accountStatus) accountStatus.textContent = "Enter your recovery key.";
            return;
        }

        submitNameBtn.disabled = true;
        if (accountStatus) accountStatus.textContent = recoveryMode ? "RESTORING YOUR SOUL PROFILE..." : "BINDING YOUR SOUL...";
        try {
            const response = await fetch("/api/members", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mode: recoveryMode ? "recover" : "register",
                    signet,
                    ...(recoveryMode ? { recoveryKey } : {})
                })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.success) {
                if (!recoveryMode && response.status === 409) setAccountMode(true);
                throw new Error(data.error || "Unable to bind this signet.");
            }

            localStorage.setItem("user-signet", data.member.signet);
            if (signetDisplay) signetDisplay.textContent = `THE ARCHIVE RECOGNIZES: ${data.member.signet.toUpperCase()}`;

            if (data.recoveryKey) {
                if (recoveryDisplay) recoveryDisplay.textContent = data.recoveryKey;
                if (recoveryPanel) recoveryPanel.hidden = false;
                if (recoveryInput) recoveryInput.hidden = true;
                if (submitNameBtn) submitNameBtn.hidden = true;
                if (toggleRecoveryBtn) toggleRecoveryBtn.hidden = true;
                if (accountHelp) accountHelp.textContent = "Your Soul Profile is bound. Save this recovery key before continuing.";
                if (accountStatus) accountStatus.textContent = data.recoveryKeyNotice || "Save this key privately.";
            } else {
                if (nameModal) nameModal.style.display = "none";
            }

            if (!recoveryMode) {
                fetch("/api/telegram", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        type: "identify_self",
                        user: signet,
                        details: "A soul has entered the realm."
                    })
                }).catch(() => {});
                postEvent("identify_self");
            }
        } catch (error) {
            if (accountStatus) accountStatus.textContent = error.message || "Unable to access the soul profile.";
        } finally {
            submitNameBtn.disabled = false;
        }
    });

    copyRecoveryBtn?.addEventListener("click", async () => {
        const key = recoveryDisplay?.textContent || "";
        if (!key) return;
        try {
            await navigator.clipboard.writeText(key);
            if (accountStatus) accountStatus.textContent = "RECOVERY KEY COPIED. Store it somewhere private.";
        } catch {
            if (accountStatus) accountStatus.textContent = "Select and copy the recovery key above.";
        }
    });

    finishAccountBtn?.addEventListener("click", () => {
        if (nameModal) nameModal.style.display = "none";
    });

    nameInput?.addEventListener("keydown", event => {
        if (event.key === "Enter") submitNameBtn?.click();
    });
    recoveryInput?.addEventListener("keydown", event => {
        if (event.key === "Enter") submitNameBtn?.click();
    });

    /* =============================================================
       SERVER-SIDE ADMIN AUTH
       ============================================================= */
    const adminModal = document.getElementById("admin-modal");
    const adminInput = document.getElementById("admin-passcode-input");
    const submitAdminBtn = document.getElementById("submit-admin-code");

    if (mainTitle && adminModal) {
        let clickCount = 0;
        mainTitle.addEventListener("click", () => {
            clickCount++;
            if (clickCount >= 3) {
                adminModal.style.display = "flex";
                adminInput?.focus();
                clickCount = 0;
            }
            setTimeout(() => { clickCount = 0; }, 1000);
        });
    }

    async function authenticateAdmin() {
        const code = adminInput?.value.trim() || "";
        if (!code) return;

        submitAdminBtn.disabled = true;
        try {
            const response = await fetch("/api/admin/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code })
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.success) throw new Error(data.error || "Access denied.");

            window.location.href = "../admin/admin.html";
        } catch (error) {
            alert(error.message || "THE EMPEROR REJECTS THIS INCANTATION.");
            if (adminInput) adminInput.value = "";
        } finally {
            submitAdminBtn.disabled = false;
        }
    }

    submitAdminBtn?.addEventListener("click", authenticateAdmin);
    adminInput?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") authenticateAdmin();
        if (e.key === "Escape") closeAdminModal();
    });

    // Close the forbidden gateway when the user clicks the empty backdrop.
    // Clicking the dialog itself keeps the gateway open.
    function closeAdminModal() {
        if (!adminModal) return;
        adminModal.style.display = "none";
        if (adminInput) adminInput.value = "";
    }

    adminModal?.addEventListener("click", (event) => {
        if (event.target === adminModal) closeAdminModal();
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && adminModal?.style.display === "flex") {
            closeAdminModal();
        }
    });

    function setupArchivePortal() {
        if (!archivePortal) return;

        const configured = galleryPortalClips
            .filter(item => ["Otm", "Cleave", "Tape"].includes(item?.vault) && item?.filename)
            .map(item => ({ vault: item.vault, filename: item.filename }));

        const fallback = Object.entries(window.ArchiveClips || {}).flatMap(([vault, filenames]) =>
            ["Otm", "Cleave", "Tape"].includes(vault) && Array.isArray(filenames)
                ? filenames.filter(Boolean).map(filename => ({ vault, filename }))
                : []
        );

        // Selected clips are an unlimited pool. Only an empty admin selection
        // falls back to the complete gallery clip pool.
        const clips = configured.length ? configured : fallback;
        if (!clips.length) return;

        const video = document.createElement("video");
        video.className = "portal-hover-video";
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.preload = "auto";
        archivePortal.appendChild(video);

        let currentClipIndex = -1;

        const pickClip = () => {
            if (clips.length === 1) {
                currentClipIndex = 0;
                return clips[0];
            }

            let nextIndex = Math.floor(Math.random() * clips.length);
            if (nextIndex === currentClipIndex) {
                nextIndex = (nextIndex + 1) % clips.length;
            }
            currentClipIndex = nextIndex;
            return clips[nextIndex];
        };

        const loadClip = () => {
            const selected = pickClip();
            video.pause();
            video.removeAttribute("src");
            video.src = `../gallery/${encodeURIComponent(selected.vault)}/Clips/${encodeURIComponent(selected.filename)}`;
            video.load();
        };

        const playClip = () => {
            if (!archivePortal.matches(":hover")) return;

            const play = () => {
                video.play()
                    .then(() => archivePortal.classList.add("video-active"))
                    .catch(() => {});
            };

            if (video.readyState >= 2) {
                if (video.readyState >= 1) video.currentTime = 0;
                play();
            } else {
                video.addEventListener("canplay", play, { once: true });
            }
        };

        video.addEventListener("error", () => {
            archivePortal.classList.remove("video-active");
            if (clips.length > 1) {
                loadClip();
                playClip();
            }
        });

        video.addEventListener("loadeddata", () => {
            if (archivePortal.matches(":hover")) playClip();
        });

        archivePortal.addEventListener("mouseenter", () => {
            if (video.readyState >= 1) video.currentTime = 0;
            playClip();
        });

        archivePortal.addEventListener("mouseleave", () => {
            video.pause();
            archivePortal.classList.remove("video-active");
        });

        loadClip();
    }

    const realmConfig = await loadRealmConfig();
    setupArchivePortal();
});
