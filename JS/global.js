document.addEventListener("DOMContentLoaded", () => {
    window.NetherStorage = window.NetherStorage || {
        get(key, fallback = null) {
            try {
                const value = localStorage.getItem(key);
                return value === null ? fallback : value;
            } catch {
                return fallback;
            }
        },
        getJSON(key, fallback = null) {
            try {
                const value = localStorage.getItem(key);
                return value === null ? fallback : JSON.parse(value);
            } catch {
                return fallback;
            }
        },
        set(key, value) {
            try {
                localStorage.setItem(key, value);
                return true;
            } catch {
                return false;
            }
        },
        setJSON(key, value) {
            try {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } catch {
                return false;
            }
        }
    };

    // ================================================================
    // 1. OCCULT CURSOR (subtle ring, desktop only)
    // ================================================================
    const cursor = document.getElementById("occult-cursor");
    if (cursor) {
        document.addEventListener("mousemove", (event) => {
            cursor.style.left = `${event.clientX}px`;
            cursor.style.top = `${event.clientY}px`;
        }, { passive: true });
    }

    // ================================================================
    // 2. PARTICLE / ASH CANVAS (skipped when 3D castle owns #castle-3d-canvas)
    // ================================================================
    const canvas = document.getElementById("particle-canvas");
    if (canvas && !document.getElementById("castle-3d-canvas")) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
            let width = canvas.width = window.innerWidth;
            let height = canvas.height = window.innerHeight;
            window.addEventListener("resize", () => {
                width = canvas.width = window.innerWidth;
                height = canvas.height = window.innerHeight;
            }, { passive: true });

            const particles = Array.from({ length: 36 }, () => ({
                x: Math.random() * width,
                y: Math.random() * height,
                size: Math.random() * 1.8 + 0.5,
                speedY: Math.random() * 0.5 + 0.18,
                speedX: (Math.random() - 0.5) * 0.25,
                opacity: Math.random() * 0.45 + 0.15
            }));

            function animateParticles() {
                ctx.clearRect(0, 0, width, height);
                ctx.fillStyle = "rgba(212, 175, 55, 0.55)";
                particles.forEach((p) => {
                    p.y -= p.speedY;
                    p.x += p.speedX;
                    if (p.y < 0) {
                        p.y = height;
                        p.x = Math.random() * width;
                    }
                    ctx.globalAlpha = p.opacity;
                    ctx.fillRect(p.x, p.y, p.size, p.size);
                });
                ctx.globalAlpha = 1;
                requestAnimationFrame(animateParticles);
            }
            animateParticles();
        }
    }

    // ================================================================
    // 3. SHARED UI SOUND EFFECTS (root-relative paths so nested routes work)
    // ================================================================
    const metalShing = new Audio("/bg/metal-shing.mp3");
    const pageTurn = new Audio("/bg/page-turn.mp3");
    metalShing.preload = "none";
    pageTurn.preload = "none";
    metalShing.volume = 0.45;
    pageTurn.volume = 0.35;

    function playSound(audioObject) {
        if (!audioObject) return;
        try {
            audioObject.currentTime = 0;
            audioObject.play().catch(() => {});
        } catch {}
    }

    document.addEventListener("click", (event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (!target) return;
        const button = target.closest("button, .interactive");
        if (button) playSound(metalShing);

        const link = target.closest("a");
        if (!link) return;
        const href = link.getAttribute("href");
        if (!href || href.startsWith("#") || href.startsWith("javascript:") || href.startsWith("mailto:") || link.hasAttribute("download") || link.target === "_blank") return;
        try {
            const dest = new URL(href, window.location.href);
            if (dest.origin === window.location.origin) playSound(pageTurn);
        } catch {}
    });

    // ================================================================
    // 4. VISITED PORTALS STATE
    // ================================================================
    const emblemEl = document.getElementById("badge-emblem");
    const visitedPortals = window.NetherStorage.getJSON("nether-visited-portals", []);
    const visited = Array.isArray(visitedPortals) ? visitedPortals : [];
    const currentPath = window.location.pathname.toLowerCase();

    if (currentPath === "/" || currentPath.endsWith("/index") || currentPath.endsWith("/index.html")) visited.push("home");
    if (currentPath.includes("oracle")) visited.push("oracle");
    if (currentPath.includes("gallery")) visited.push("gallery");
    if (currentPath.includes("contact")) visited.push("contact");

    const uniqueVisited = [...new Set(visited)];
    window.NetherStorage.setJSON("nether-visited-portals", uniqueVisited);

    if (emblemEl) {
        const specialAdminBadge = window.NetherStorage.get("nether-admin-badge");
        if (specialAdminBadge) emblemEl.textContent = specialAdminBadge;
        else if (uniqueVisited.includes("oracle") && uniqueVisited.includes("gallery") && uniqueVisited.includes("contact")) emblemEl.textContent = "🩸";
        else if (uniqueVisited.includes("oracle") && uniqueVisited.includes("gallery")) emblemEl.textContent = "🖤";
        else if (uniqueVisited.includes("oracle")) emblemEl.textContent = "🔴";
        else emblemEl.textContent = "✦";
    }

    // ================================================================
    // 5. MOBILE TOUCH + VIEWPORT FIX
    // ================================================================
    const setMobileHeight = () => {
        const vh = window.innerHeight * 0.01;
        document.documentElement.style.setProperty("--vh", `${vh}px`);
    };
    window.addEventListener("resize", setMobileHeight, { passive: true });
    setMobileHeight();
});

// ================================================================
// NETHERWORLD UI BEHAVIOUR & INLINE TOASTS (no window.alert/prompt)
// ================================================================
(() => {
    "use strict";

    function ensureToastHost() {
        let host = document.getElementById("nether-toast-stack");
        if (!host) {
            host = document.createElement("div");
            host.id = "nether-toast-stack";
            host.setAttribute("aria-live", "polite");
            document.body.appendChild(host);
        }
        return host;
    }

    function showToast(message, type = "info", duration = 4200) {
        if (!message) return;
        const host = ensureToastHost();
        const item = document.createElement("div");
        item.className = `nether-toast nether-toast-${type}`;
        item.textContent = String(message).slice(0, 260);
        host.appendChild(item);
        window.setTimeout(() => {
            item.classList.add("is-fading");
            window.setTimeout(() => item.remove(), 350);
        }, duration);
    }

    const boot = () => {
        const root = document.documentElement;

        document.addEventListener("keydown", (event) => {
            if (event.key !== "Escape") return;
            const openModal = document.querySelector(".modal-overlay:not(.hidden):not([hidden]), [role='dialog']:not(.hidden):not([hidden])");
            if (openModal) {
                const close = openModal.querySelector("[id*='close'], .close-btn, .theater-close");
                if (close instanceof HTMLElement) {
                    close.click();
                    return;
                }
            }
            const menu = document.getElementById("realm-side-menu");
            const closeBtn = document.getElementById("realm-menu-close");
            if (menu && menu.classList.contains("open") && closeBtn instanceof HTMLElement) {
                closeBtn.click();
            }
        });

        function restoreLoadingButton(button) {
            if (!(button instanceof HTMLButtonElement)) return;
            if (button.dataset.originalLabel !== undefined) {
                button.textContent = button.dataset.originalLabel;
                delete button.dataset.originalLabel;
            }
            button.disabled = false;
            delete button.dataset.keepLoading;
        }

        window.NetherUI = window.NetherUI || {};
        window.NetherUI.restoreLoadingButton = restoreLoadingButton;
        window.NetherUI.toast = showToast;
        window.NetherUI.setStatus = (element, message, type = "info") => {
            if (!element) return;
            element.textContent = message || "";
            element.classList.remove("ui-status", "success-state", "error-state", "loading-state");
            if (message) {
                element.classList.add("ui-status");
                if (type === "error") element.classList.add("error-state");
                else if (type === "success") element.classList.add("success-state");
                else if (type === "loading") element.classList.add("loading-state");
            }
        };

        const syncViewport = () => {
            root.style.setProperty("--nw-vh", String(window.innerHeight * 0.01) + "px");
        };
        syncViewport();
        window.addEventListener("resize", syncViewport, { passive: true });
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
        boot();
    }
})();
