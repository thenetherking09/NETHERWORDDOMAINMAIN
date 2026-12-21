"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Mode = "login" | "register" | "recover";

export function SignetPortal() {
  const router = useRouter();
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
    setBusy(true); setStatus(""); setError(""); setNewRecoveryKey("");
    try {
      const response = await fetch("/api/auth/signet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ mode, signet: signet.trim(), password, ...(mode === "recover" ? { recoveryKey } : {}) }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; recoveryKey?: string; recoveryKeyNotice?: string };
      if (!response.ok) throw new Error(result.error || "Account authentication failed.");
      if (result.recoveryKey) {
        setNewRecoveryKey(result.recoveryKey);
        setStatus(result.recoveryKeyNotice || "Save this recovery key securely.");
        setPassword(""); setRecoveryKey("");
        return;
      }
      router.push("/realm?message=welcome");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Account authentication failed.");
    } finally { setBusy(false); }
  };

  const copyRecoveryKey = async () => {\n    try {\n      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");\n      await navigator.clipboard.writeText(newRecoveryKey);\n      setStatus("Recovery key copied. Store it somewhere private and safe.");\n      setError("");\n    } catch {\n      setError("Automatic copy is unavailable. Select the recovery key above and copy it manually.");\n    }\n  };\n\n  const changeMode = (next: Mode) => {
    setMode(next); setStatus(""); setError(""); setNewRecoveryKey(""); setRecoveryKey(""); setPassword("");
  };

  return (
    <section className="auth-card signet-auth-card" aria-labelledby="signet-auth-title">
      <span className="panel-status">SIGNET · SECURE ACCOUNT ACCESS</span>
      <h2 id="signet-auth-title">{mode === "register" ? "Create an account" : mode === "recover" ? "Recover your account" : "Sign in"}</h2>
      <p className="auth-note">
        {mode === "register" ? "Choose a unique Signet name and password. A one-time recovery key will be generated." :
          mode === "recover" ? "Use your Signet name and saved recovery key to choose a new password. Telegram access is not required." :
          "Enter the Signet name and password you registered with."}
      </p>
      <div className="signet-mode-switch" role="group" aria-label="Account operation">
        <button type="button" className={mode === "login" ? "is-active" : ""} onClick={() => changeMode("login")} disabled={busy || Boolean(newRecoveryKey)}>Sign in</button>
        <button type="button" className={mode === "register" ? "is-active" : ""} onClick={() => changeMode("register")} disabled={busy || Boolean(newRecoveryKey)}>Create account</button>
        <button type="button" className={mode === "recover" ? "is-active" : ""} onClick={() => changeMode("recover")} disabled={busy || Boolean(newRecoveryKey)}>Recover</button>
      </div>
      <form className="signet-form" onSubmit={submit}>
        <label className="auth-label" htmlFor="signet-account-name">Signet name</label>
        <input id="signet-account-name" className="auth-input" name="signet" value={signet} onChange={event => setSignet(event.target.value)} minLength={2} maxLength={40} autoComplete="username" placeholder="Your unique Signet name" required disabled={busy || Boolean(newRecoveryKey)} />
        {mode === "recover" ? <>
          <label className="auth-label" htmlFor="signet-recovery-key">Recovery key</label>
          <input id="signet-recovery-key" className="auth-input" name="recoveryKey" value={recoveryKey} onChange={event => setRecoveryKey(event.target.value)} autoComplete="off" placeholder="Your saved recovery key" required disabled={busy} />
        </> : null}
        <label className="auth-label" htmlFor="signet-password">{mode === "recover" ? "New password" : "Password"}</label>
        <input id="signet-password" className="auth-input" type="password" name="password" value={password} onChange={event => setPassword(event.target.value)} minLength={mode === "login" ? 1 : 12} maxLength={128} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "login" ? "Your password" : "At least 12 characters"} required disabled={busy || Boolean(newRecoveryKey)} />
        <button className="auth-button" type="submit" disabled={busy || Boolean(newRecoveryKey)}>{busy ? "Please wait…" : mode === "register" ? "Create account" : mode === "recover" ? "Reset password" : "Sign in"}</button>
      </form>
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      {status ? <p className="auth-message" role="status">{status}</p> : null}
      {newRecoveryKey ? <div className="recovery-key-panel">
        <strong>Your recovery key</strong><code>{newRecoveryKey}</code>
        <p>Copy and store this key privately. It will not be shown again.</p>
        <button type="button" className="auth-button auth-button-secondary" onClick={copyRecoveryKey}>Copy recovery key</button>
        <button type="button" className="auth-button" onClick={() => window.location.assign("/realm?message=welcome")}>I have saved it — continue</button>
      </div> : null}
    </section>
  );
}
