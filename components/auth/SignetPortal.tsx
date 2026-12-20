"use client";

import { useState, type FormEvent } from "react";

type Mode = "login" | "register" | "recover" | "emperor";

export function SignetPortal() {
  const [mode, setMode] = useState<Mode>("login");
  const [signet, setSignet] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [newRecoveryKey, setNewRecoveryKey] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    setError("");
    setNewRecoveryKey("");
    try {
      const response = await fetch(mode === "emperor" ? "/api/bootstrap/emperor/register" : "/api/auth/signet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(mode === "emperor"
          ? { bootstrapKey: recoveryKey, password }
          : { mode, signet: signet.trim(), password, ...(mode === "recover" ? { recoveryKey } : {}) }),
      });
      const result = await response.json() as { error?: string; recoveryKey?: string; recoveryKeyNotice?: string; message?: string; signInRequired?: boolean };
      if (!response.ok) throw new Error(result.error || "Signet authentication failed.");
      if (result.recoveryKey) {
        setNewRecoveryKey(result.recoveryKey);
        setStatus(result.recoveryKeyNotice || result.message || "Save this recovery key securely.");
        setPassword("");
        setRecoveryKey("");
        return;
      }
      window.location.assign("/realm?message=welcome");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Signet authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const changeMode = (next: Mode) => {
    setMode(next);
    setStatus("");
    setError("");
    setNewRecoveryKey("");
    if (next === "emperor") setSignet("NETHERWORLD DOMAIN EMPEROR");
    else if (mode === "emperor") setSignet("");
    setRecoveryKey("");
    setPassword("");
  };

  return (
    <section className="auth-card signet-auth-card" aria-labelledby="signet-auth-title">
      <span className="panel-status">PERSONAL SIGNET · PASSWORD AUTHENTICATION</span>
      <h2 id="signet-auth-title">{mode === "emperor" ? "Founder Signet" : mode === "register" ? "Inscribe a Signet" : mode === "recover" ? "Restore Your Signet" : "Enter the Domain"}</h2>
      <p className="auth-note">
        {mode === "emperor"
          ? "This one-time founder operation uses the private server bootstrap key to authorize the fixed Emperor Signet. Choose a separate permanent password; a separate recovery key will be generated."
          : mode === "register"
          ? "Choose a unique Signet name and password. A one-time recovery key will be generated for your account."
          : mode === "recover"
            ? "Use your Signet name and saved recovery key to choose a new password."
            : "Enter the Signet name and password you registered with."}
      </p>

      <div className="signet-mode-switch" role="group" aria-label="Signet operation">
        <button type="button" className={mode === "login" ? "is-active" : ""} onClick={() => changeMode("login")}>Sign in</button>
        <button type="button" className={mode === "register" ? "is-active" : ""} onClick={() => changeMode("register")}>Create Signet</button>
        <button type="button" className={mode === "recover" ? "is-active" : ""} onClick={() => changeMode("recover")}>Recover</button>
        <button type="button" className={mode === "emperor" ? "is-active" : ""} onClick={() => changeMode("emperor")}>Founder</button>
      </div>

      <form className="signet-form" onSubmit={submit}>
        {mode === "emperor" ? (
          <>
            <label className="auth-label" htmlFor="emperor-signet-name">Sovereign Signet</label>
            <input id="emperor-signet-name" className="auth-input" value="NETHERWORLD DOMAIN EMPEROR" readOnly />
            <label className="auth-label" htmlFor="emperor-bootstrap-key">One-time bootstrap key</label>
            <input id="emperor-bootstrap-key" className="auth-input" type="password" value={recoveryKey} onChange={(event) => setRecoveryKey(event.target.value)} autoComplete="off" placeholder="Enter the server-configured bootstrap key" required disabled={busy} />
          </>
        ) : (
          <>
            <label className="auth-label" htmlFor="signet-account-name">Signet name</label>
            <input id="signet-account-name" className="auth-input" name="signet" value={signet} onChange={(event) => setSignet(event.target.value)} minLength={2} maxLength={40} autoComplete="username" placeholder="Your unique Signet name" required disabled={busy || Boolean(newRecoveryKey)} />
          </>
        )}

        {mode === "recover" ? (
          <>
            <label className="auth-label" htmlFor="signet-recovery-key">Recovery key</label>
            <input id="signet-recovery-key" className="auth-input" name="recoveryKey" value={recoveryKey} onChange={(event) => setRecoveryKey(event.target.value)} autoComplete="off" placeholder="Your saved recovery key" required disabled={busy} />
            <label className="auth-label" htmlFor="signet-new-password">New password</label>
            <input id="signet-new-password" className="auth-input" type="password" name="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} autoComplete="new-password" placeholder="At least 12 characters" required disabled={busy} />
          </>
        ) : (
          <>
            <label className="auth-label" htmlFor="signet-password">{mode === "emperor" ? "Choose your Emperor password" : "Password"}</label>
            <input id="signet-password" className="auth-input" type="password" name="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === "login" ? 1 : 12} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "login" ? "Your password" : "At least 12 characters"} required disabled={busy || Boolean(newRecoveryKey)} />
          </>
        )}

        <button className="auth-button" type="submit" disabled={busy || Boolean(newRecoveryKey)}>
          {busy ? "Please wait…" : mode === "emperor" ? "Establish Emperor Signet" : mode === "register" ? "Create my Signet" : mode === "recover" ? "Reset password" : "Enter the Domain"}
        </button>
      </form>

      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      {status ? <p className="auth-message" role="status">{status}</p> : null}
      {newRecoveryKey ? (
        <div className="recovery-key-panel">
          <strong>Your new recovery key</strong>
          <code>{newRecoveryKey}</code>
          <p>Copy this key and store it somewhere private and secure. It will not be shown again. Do not send it to anyone, including the Castle team.</p>
          <button type="button" className="auth-button auth-button-secondary" onClick={() => navigator.clipboard.writeText(newRecoveryKey)}>Copy recovery key</button>
          <button type="button" className="auth-button" onClick={() => window.location.assign("/realm?message=welcome")}>I have saved it — continue</button>
        </div>
      ) : null}
    </section>
  );
}
