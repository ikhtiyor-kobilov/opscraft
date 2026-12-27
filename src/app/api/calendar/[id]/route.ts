import { eq } from "drizzle-orm";
import { db } from "@/db";
import { events } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { canControl, canSee } from "@/lib/knowledge/access";
import { getEvent, updateEvent } from "@/lib/ops/calendar";
import { eventSchema, eventSkip } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

const patchSchema = editOf(eventSchema).extend(eventSkip.shape);

export const GET = withAuth(async ({ user, params }) => {
  const event = await getEvent(idParam(params));
  // A private event of somebody else is reported as absent, not as forbidden.
  return event && canSee(event, user) ? json({ event }) : apiError("Event not found", 404);
});

export const PATCH = withPermission("event:manage", async ({ user, request, params }) => {
  const input = await readBody(request, patchSchema);
  const current = await getEvent(idParam(params));
  if (!current || !canSee(current, user)) return apiError("Event not found", 404);
  if (input.visibility && input.visibility !== current.visibility && !canControl(current, user)) return apiError("Only the owner can change who sees this", 403);
  return json({ event: await updateEvent(current, user, input) });
});

export const DELETE = withPermission("event:manage", async ({ user, params }) => {
  const current = await getEvent(idParam(params));
  if (!current || !canSee(current, user)) return apiError("Event not found", 404);
  if (!canControl(current, user)) return apiError("Only the owner or an editor can delete this", 403);
  await db.delete(events).where(eq(events.id, current.id));
  if (current.visibility === "team") await audit(user, "deleted", "event", current.id, `deleted event “${current.title}”`);
  return json({ ok: true });
});
