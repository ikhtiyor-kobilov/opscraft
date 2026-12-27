import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { SheetGrid } from "@/components/sheet-grid";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import { getSheet, listSheetRows } from "@/lib/knowledge/queries";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const user = await requireSection("sheets");
  const sheet = await getSheet(Number((await params).id));
  return { title: sheet && canSee(sheet, user) ? sheet.title : undefined };
}

export default async function SheetPage({ params }: Props) {
  const [{ t }, { id }, user] = await Promise.all([getI18n(), params, requireSection("sheets")]);
  const sheet = await getSheet(Number(id));
  if (!sheet || !canSee(sheet, user)) notFound();
  return (
    <div className="space-y-4">
      <BackLink href="/sheets">{t("nav.sheets")}</BackLink>
      <PageHeader title={sheet.title} description={sheet.description} />
      <SheetGrid key={sheet.id} sheet={sheet} rows={await listSheetRows(sheet.id)} canEdit={canChange(sheet, user, "sheet:write")} canControl={canControl(sheet, user)} />
    </div>
  );
}
