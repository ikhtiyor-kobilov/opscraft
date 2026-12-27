"use client";

import { Check, Circle } from "lucide-react";
import { ActionButton } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";

/** The circle before a row: one press finishes it, the message that follows takes it back. */
export function FinishButton({ url, title, body, undo, toast }: { url: string; title: string; body: object; undo: object; toast: string }) {
  const { t } = useI18n();
  return (
    <ActionButton url={url} method="PATCH" body={body} undo={undo} toast={toast} title={t("tk.finish", { title })} className="tool group/finish">
      <span className="relative">
        <Circle size={19} />
        <Check size={11} strokeWidth={3} className="absolute inset-0 m-auto opacity-0 group-hover/finish:opacity-100 group-focus-visible/finish:opacity-100" />
      </span>
    </ActionButton>
  );
}
