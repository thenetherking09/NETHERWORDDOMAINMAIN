document.addEventListener("DOMContentLoaded", () => {
    const menu = document.getElementById("realm-side-menu");
    const scrim = document.getElementById("realm-menu-scrim");
    const toggle = document.getElementById("realm-menu-toggle");
    const close = () => {
        menu?.classList.remove("open");
        scrim?.classList.remove("open");
        menu?.setAttribute("aria-hidden", "true");
        toggle?.setAttribute("aria-expanded", "false");
    };
    toggle?.addEventListener("click", () => {
        const open = !menu?.classList.contains("open");
        menu?.classList.toggle("open", open);
        scrim?.classList.toggle("open", open);
        menu?.setAttribute("aria-hidden", String(!open));
        toggle?.setAttribute("aria-expanded", String(open));
    });
    scrim?.addEventListener("click", close);
    document.getElementById("realm-menu-close")?.addEventListener("click", close);
    document.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
});
