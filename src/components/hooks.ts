"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";

/** Closes a popover on Escape, on a press outside it, and when focus leaves it. */
export function useDismiss(onClose: () => void, active: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!active) return;
    const outside = (target: EventTarget | null) => ref.current !== null && target instanceof Node && !ref.current.contains(target);
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target)) onClose();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (outside(event.relatedTarget)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      // The focused item disappears with the popover; the button that opened it comes first in the wrapper.
      ref.current?.querySelector<HTMLElement>("button")?.focus();
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusout", onFocusOut, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("focusout", onFocusOut, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [active, onClose]);
  return ref;
}

/**
 * Asks before unsaved text is lost, both on closing the tab and on following a link inside the console.
 * shortcut: the back button and the palette are not covered, add them when Next.js can block a navigation itself.
 */
export function useUnsaved(dirty: boolean) {
  const { t } = useI18n();
  const question = t("common.leaveAsk");
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (link.pathname === window.location.pathname || window.confirm(question)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, question]);
}

/** A form that opens from its button or from `?new=1` in the address, which is how the menu and the palette reach it. */
export function useNewForm() {
  const router = useRouter();
  const pathname = usePathname();
  const asked = useSearchParams().has("new");
  const [pressed, setPressed] = useState(false);
  return {
    open: pressed || asked,
    show: () => setPressed(true),
    close: () => {
      setPressed(false);
      if (!asked) return;
      // Reloading the page must not open the form again. The filters stay.
      const params = new URLSearchParams(window.location.search);
      params.delete("new");
      router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
    },
  };
}
