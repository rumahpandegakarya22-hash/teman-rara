"use client";

import { useEffect, useRef } from "react";

type Api = {
  render: (el: HTMLElement, opsi: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/**
 * Widget Turnstile. Token ikut FormData sebagai `cf-turnstile-response`.
 * Token hanya sekali pakai: ganti `key` komponen untuk meminta yang baru.
 */
export default function Turnstile({ siteKey, onToken }: { siteKey: string; onToken: (token: string) => void }) {
  const wadah = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let id: string | undefined;
    const pasang = () => {
      const api = (window as { turnstile?: Api }).turnstile;
      if (!api || !wadah.current || id !== undefined) return;
      id = api.render(wadah.current, {
        sitekey: siteKey,
        callback: onToken,
        "expired-callback": () => onToken(""),
        "error-callback": () => onToken(""),
      });
    };

    let script = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", pasang);
    pasang();

    return () => {
      script.removeEventListener("load", pasang);
      if (id !== undefined) (window as { turnstile?: Api }).turnstile?.remove(id);
      onToken("");
    };
  }, [siteKey, onToken]);

  return <div ref={wadah} className="min-h-16" />;
}
