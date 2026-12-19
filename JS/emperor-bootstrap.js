document.addEventListener("DOMContentLoaded", async () => {
  const panel = document.getElementById("emperor-bootstrap-panel");
  const input = document.getElementById("emperor-bootstrap-key");
  const button = document.getElementById("emperor-bootstrap-submit");
  const status = document.getElementById("emperor-bootstrap-status");
  if (!panel || !input || !button || !status) return;

  try {
    const response = await fetch("/api/identity", {
      credentials:"same-origin",
      cache:"no-store"
    });
    const data = await response.json().catch(() => ({}));
    const identity = data.identity;
    if (!response.ok || identity?.signet !== "NETHERWORLD DOMAIN EMPEROR" || identity?.rank === "Emperor") return;
    panel.hidden = false;
  } catch {
    return;
  }

  button.addEventListener("click", async () => {
    const bootstrapKey = input.value;
    if (!bootstrapKey) {
      status.textContent = "Enter the one-time founder verification key.";
      return;
    }
    button.disabled = true;
    status.textContent = "Verifying the Founder Signet with the sovereign registry…";
    try {
      const response = await fetch("/api/castle-authority", {
        method:"POST",
        credentials:"same-origin",
        cache:"no-store",
        headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({ action:"bootstrap_sovereign", bootstrapKey })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Founder Signet verification failed.");
      }
      input.value = "";
      status.textContent = "The Founder Signet is bound. Reloading your sovereign identity…";
      window.location.reload();
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  });
});
