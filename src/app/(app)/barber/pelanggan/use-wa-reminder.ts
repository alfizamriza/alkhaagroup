"use client";

import { useState, useTransition } from "react";
import { sendReminder } from "./reminder-actions";

/**
 * Opens WhatsApp for a reminder. The tab is opened inside the click (browsers block pop-ups opened
 * after an await) and pointed to wa.me only after the database accepted the reminder; otherwise it is
 * closed and the reason returned. If the pop-up was blocked, `fallbackUrl` holds the link to show.
 */
export function useWaReminder() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);

  function open(customerId: string, templateId: string, onSent?: () => void) {
    setError(null);
    setFallbackUrl(null);
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    startTransition(async () => {
      const res = await sendReminder(customerId, templateId);
      if (!res.ok) {
        tab?.close();
        setError(res.message);
        return;
      }
      if (tab) tab.location.href = res.url;
      else setFallbackUrl(res.url);
      onSent?.();
    });
  }

  return { open, pending, error, fallbackUrl };
}
