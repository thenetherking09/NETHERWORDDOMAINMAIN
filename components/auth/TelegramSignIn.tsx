"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type TelegramAuthData = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
};

declare global {
  interface Window {
    onTelegramAuth?: (user: TelegramAuthData) => void;
  }
}

type Props = { botUsername: string };

export function TelegramSignIn({ botUsername }: Props) {
  const [signetName, setSignetName] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [widgetReady, setWidgetReady] = useState(false);
  const [widgetAttempt, setWidgetAttempt] = useState(0);
  const signetNameRef = useRef("");
  const busyRef = useRef(false);
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!botUsername || !mountRef.current) return;

    let active = true;
    setWidgetReady(false);
    setStatus("");
    mountRef.current.replaceChildren();

    window.onTelegramAuth = async (user) => {
      const chosenSignet = signetNameRef.current.trim();
      if (chosenSignet.length < 2 || chosenSignet.length > 80) {
        setStatus("Enter a Signet name between 2 and 80 characters before continuing with Telegram.");
        return;
      }
      if (busyRef.current) return;

      busyRef.current = true;
      setBusy(true);
      setStatus("Verifying your Telegram Signet…");
      try {
        const response = await fetch("/api/auth/telegram", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ ...user, signet_name: chosenSignet }),
        });
        const result = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(result.error || "Telegram verification failed.");
        window.location.assign("/realm?message=telegram-welcome");
      } catch (error) {
        busyRef.current = false;
        setBusy(false);
        setStatus(error instanceof Error ? error.message : "Unable to verify Telegram.");
      }
    };

    const script = document.createElement("script");
    script.async = true;
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "4");
    script.setAttribute("data-userpic", "false");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    script.onload = () => {
      if (active) setWidgetReady(true);
    };
    script.onerror = () => {
      if (active) {
        setWidgetReady(false);
        setStatus("Telegram's sign-in button could not load. Check the bot domain in BotFather, then select Retry Telegram sign-in.");
      }
    };
    mountRef.current.appendChild(script);

    return () => {
      active = false;
      delete window.onTelegramAuth;
      mountRef.current?.replaceChildren();
    };
  }, [botUsername, widgetAttempt]);

  const retryWidget = useCallback(() => {
    setStatus("Reloading Telegram sign-in…");
    setWidgetAttempt((attempt) => attempt + 1);
  }, []);

  if (!botUsername) {
    return (
      <p className="auth-note" role="status">
        Telegram Signet is awaiting the bot username configuration.
      </p>
    );
  }

  return (
    <div className="telegram-signin">
      <label className="auth-label signet-name-label" htmlFor="signet-name">
        Signet name
        <input
          id="signet-name"
          className="auth-input"
          type="text"
          name="signet_name"
          value={signetName}
          onChange={(event) => {
            signetNameRef.current = event.target.value;
            setSignetName(event.target.value);
            if (status) setStatus("");
          }}
          minLength={2}
          maxLength={80}
          autoComplete="nickname"
          placeholder="Enter the name inscribed on your Signet"
          disabled={busy}
          required
        />
      </label>
      <p className="auth-note signet-name-help">
        This is the name displayed on your Castle identity. You can type it yourself.
      </p>

      <div className="telegram-login-area" aria-live="polite">
        <div ref={mountRef} id="telegram-signin-mount" />
        <button
          className="auth-button telegram-widget-retry"
          type="button"
          onClick={retryWidget}
          disabled={busy}
        >
          {widgetReady ? "Reload Telegram sign-in" : "Retry Telegram sign-in"}
        </button>
      </div>

      {busy ? <span className="auth-note" role="status">Verifying your identity…</span> : null}
      {status && !busy ? <p className="auth-error" role="alert">{status}</p> : null}
      <noscript>Enable JavaScript to enter with Telegram.</noscript>
    </div>
  );
}
