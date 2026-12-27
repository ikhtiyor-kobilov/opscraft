import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { runbooks, runs } from "@/db/schema";
import { HttpError, json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { parseRunSteps } from "@/lib/markdown";
import { runSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const POST = withWriter(async ({ user, request }) => {
  const input = await readBody(request, runSchema);

  // The row is locked so that two people pressing "start" together get one checklist, not two halves.
  const { runbook, run, joined } = await db.transaction(async (tx) => {
    const [runbook] = await tx.select().from(runbooks).where(eq(runbooks.id, input.runbookId)).for("update").limit(1);
    if (!runbook) throw new HttpError("Runbook not found", 404);
    if (runbook.status !== "published") throw new HttpError("Only a published runbook can be run", 422);
    const [running] = await tx.select().from(runs).where(and(eq(runs.runbookId, runbook.id), eq(runs.status, "running"))).limit(1);
    if (running) return { runbook, run: running, joined: true };

    const steps = parseRunSteps(runbook.body);
    if (steps.length === 0) throw new HttpError("This runbook has no executable checklist. Add `- [ ] step` items to its body.", 422);
    const [created] = await tx.insert(runs).values({ runbookId: runbook.id, startedById: user.id, startedByName: user.name, status: "running", steps }).returning();
    return { runbook, run: created!, joined: false };
  });
  if (joined) return json({ run });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "ran",
    entity: "runbook",
    entityId: runbook.id,
    summary: `started executing “${runbook.title}”`,
    meta: { runId: run.id, steps: run.steps.length },
  });

  return json({ run }, 201);
}, "runbook:run");
