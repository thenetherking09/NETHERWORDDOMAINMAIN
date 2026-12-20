"use client";

import { useEffect, useState } from "react";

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
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!botUsername) return;

    window.onTelegramAuth = async (user) => {
      if (busy) return;
      setBusy(true);
      setStatus("Verifying your Telegram Signet…");
      try {
        const response = await fetch("/api/auth/telegram", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(user),
        });
        const result = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(result.error || "Telegram verification failed.");
        window.location.assign("/realm?message=telegram-welcome");
      } catch (error) {
        setBusy(false);
        setStatus(error instanceof Error ? error.message : "Unable to verify Telegram.");
      }
    };

    const scriptId = "telegram-login-widget";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://telegram.org/js/telegram-widget.js?22";
      script.async = true;
      script.setAttribute("data-telegram-login", botUsername);
      script.setAttribute("data-size", "large");
      script.setAttribute("data-radius", "2");
      script.setAttribute("data-userpic", "false");
      script.setAttribute("data-request-access", "write");
      script.setAttribute("data-onauth", "onTelegramAuth(user)");
      document.getElementById("telegram-signin-mount")?.appendChild(script);
    }

    return () => {
      delete window.onTelegramAuth;
    };
  }, [botUsername, busy]);

  if (!botUsername) {
    return (
      <p className="auth-note" role="status">
        Telegram Signet is awaiting the bot username configuration.
      </p>
    );
  }

  return (
    <div className="telegram-signin">
      <div id="telegram-signin-mount" />
      {busy ? <span className="auth-note" role="status">Verifying your identity…</span> : null}
      {status && !busy ? <p className="auth-error" role="alert">{status}</p> : null}
      <noscript>Enable JavaScript to enter with Telegram.</noscript>
    </div>
  );
}
