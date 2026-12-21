"use client";

import { useEffect, useRef, useState } from "react";

type TelegramUser = {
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
    onTelegramAccountLink?: (user: TelegramUser) => void;
  }
}

export function LinkTelegramAccount({ botUsername }: { botUsername: string }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const mountRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!botUsername || !mountRef.current) return;
    const mountNode = mountRef.current;
    let active = true;
    window.onTelegramAccountLink = async (user) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setStatus("Verifying Telegram account…");
      try {
        const response = await fetch("/api/auth/telegram/link", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(user),
        });
        const result = await response.json() as { error?: string };
        if (!response.ok) throw new Error(result.error || "Telegram could not be linked.");
        setStatus("Telegram account linked successfully.");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Telegram linking failed.");
        busyRef.current = false;
        setBusy(false);
      }
    };

    const script = document.createElement("script");
    script.async = true;
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "medium");
    script.setAttribute("data-userpic", "false");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-onauth", "onTelegramAccountLink(user)");
    script.onerror = () => active && setStatus("Telegram sign-in widget could not load.");
    mountNode.appendChild(script);
    return () => {
      active = false;
      delete window.onTelegramAccountLink;
      mountNode.replaceChildren();
    };
  }, [botUsername]);

  if (!botUsername) return <p className="auth-note">Telegram linking is not configured.</p>;
  return (
    <div className="telegram-account-link">
      <div ref={mountRef} />
      {busy ? <p className="auth-note" role="status">Linking Telegram…</p> : null}
      {status ? <p className="auth-message" role="status">{status}</p> : null}
    </div>
  );
}
