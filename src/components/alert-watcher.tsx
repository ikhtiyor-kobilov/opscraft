"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BellRing } from "lucide-react";
import { useToast } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { usePulse } from "@/components/pulse";
import { api } from "@/lib/client";

type Note = { id: number; title: string; body: string | null; href: string | null; readAt: string | null };

/** A page that was opened by address over plain HTTP may not show notifications of the system. */
const desktopState = () => (typeof Notification === "undefined" || !window.isSecureContext ? "missing" : Notification.permission);

/**
 * Says out loud what the badge on the bell only counts: a message in the corner,
 * and one from the system when the tab is in the background.
 */
export function AlertWatcher() {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const { pulse } = usePulse();
  const count = useRef(pulse.unread);
  const newest = useRef<number | null>(null);

  useEffect(() => {
    const before = count.current;
    count.current = pulse.unread;
    if (pulse.unread <= before) return;
    void api<{ items: Note[] }>("/api/notifications").then((result) => {
      if (!result.ok) return;
      const unread = result.data.items.filter((item) => !item.readAt);
      // The first look only knows how many are new; from then on the ids tell.
      const fresh = newest.current === null ? unread.slice(0, pulse.unread - before) : unread.filter((item) => item.id > newest.current!);
      newest.current = Math.max(newest.current ?? 0, ...result.data.items.map((item) => item.id));
      for (const item of fresh.slice(0, 3).reverse()) {
        const open = () => {
          void api("/api/notifications", { method: "POST", body: { id: item.id } });
          if (item.href) router.push(item.href);
        };
        const text = item.body ? `${item.title}. ${item.body}` : item.title;
        toast(text, item.href ? { label: t("nt.open"), run: open, icon: <ArrowRight size={15} /> } : undefined);
        if (!document.hidden || desktopState() !== "granted") continue;
        const shown = new Notification(item.title, { body: item.body ?? undefined, icon: "/icon.svg", tag: `opscraft-${item.id}` });
        shown.onclick = () => {
          window.focus();
          shown.close();
          open();
        };
      }
    });
  }, [pulse.unread, router, t, toast]);
  return null;
}

const subscribeNever = () => () => {};

/** The permission belongs to the browser, not to the account, so it is asked for here and stored nowhere. */
export function DesktopAlerts() {
  const { t } = useI18n();
  const first = useSyncExternalStore(subscribeNever, desktopState, () => "default" as const);
  const [answer, setAnswer] = useState<NotificationPermission | null>(null);
  const state = answer ?? first;
  return (
    <div className="flex flex-wrap items-center gap-3 p-4">
      <p className="min-w-0 flex-1 basis-64 text-[14px] text-muted">{t(`nt.desktop.${state}`)}</p>
      {state === "default" ? (
        <button type="button" className="btn btn-ghost" onClick={async () => setAnswer(await Notification.requestPermission())}>
          <BellRing size={16} /> {t("nt.desktopOn")}
        </button>
      ) : null}
    </div>
  );
}
