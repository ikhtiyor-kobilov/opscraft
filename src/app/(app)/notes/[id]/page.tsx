import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { NoteEditor } from "@/components/note-manager";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import { getText } from "@/lib/knowledge/queries";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const user = await requireSection("notes");
  const note = await getText(Number((await params).id), "notes");
  return { title: (note && canSee(note, user) && note.title) || undefined };
}

export default async function NotePage({ params }: Props) {
  const [{ t }, { id }, user] = await Promise.all([getI18n(), params, requireSection("notes")]);
  const note = await getText(Number(id), "notes");
  if (!note || !canSee(note, user)) notFound();
  return (
    <div className="mx-auto max-w-[900px] space-y-4">
      <BackLink href="/notes">{t("nav.notes")}</BackLink>
      <NoteEditor key={note.id} note={note} canEdit={canChange(note, user, "note:write")} canControl={canControl(note, user)} />
    </div>
  );
}
