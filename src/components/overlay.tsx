"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A window in the middle of the screen. The browser keeps the focus inside it and closes it on Escape. */
export function Overlay({ label, onClose, className, children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    // The browser starts at the first button; whoever opens this came to type.
    dialog.current?.querySelector("input")?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
      aria-label={label}
      className={cn("panel panel-solid mx-auto mt-[12vh] w-[min(640px,calc(100vw-24px))] max-w-none animate-pop overflow-hidden p-0 max-sm:mt-3", className)}
    >
      {children}
    </dialog>
  );
}
