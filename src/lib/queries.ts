import { and, asc, count, desc, eq, ilike, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { TRACKS } from "@/lib/ops/options";
import { paged, type Slice } from "@/lib/paging";
import { like, oneOf } from "@/lib/sql";
import { isId } from "@/lib/utils";
import { activityLog, reminders, runbookRevisions, runbookStatusEnum, runbooks, runs, users } from "@/db/schema";

export async function listRunbooks(params: {
  q?: string;
  status?: string;
  tag?: string;
  track?: string;
  /** One category after another, so that a category is not spread over every page. */
  byCategory?: boolean;
}, slice: Slice = {}) {
  const filters = [];
  const track = oneOf(params.track, TRACKS);
  if (track) filters.push(eq(runbooks.track, track));
  if (params.q?.trim()) {
    const term = like(params.q);
    filters.push(or(ilike(runbooks.title, term), ilike(runbooks.summary, term), ilike(runbooks.body, term)));
  }
  const status = oneOf(params.status, runbookStatusEnum.enumValues);
  if (status) filters.push(eq(runbooks.status, status));
  if (params.tag) {
    filters.push(sql`${params.tag} = any(${runbooks.tags})`);
  }

  const where = filters.length ? and(...filters) : undefined;
  return paged(slice, db.select({ total: count() }).from(runbooks).where(where), (limit, offset) => db
    .select({
      id: runbooks.id,
      slug: runbooks.slug,
      title: runbooks.title,
      summary: runbooks.summary,
      category: runbooks.category,
      track: runbooks.track,
      tags: runbooks.tags,
      status: runbooks.status,
      version: runbooks.version,
      estimatedMinutes: runbooks.estimatedMinutes,
      runCount: runbooks.runCount,
      lastRunAt: runbooks.lastRunAt,
      updatedAt: runbooks.updatedAt,
      authorName: users.name,
    })
    .from(runbooks)
    .leftJoin(users, eq(users.id, runbooks.authorId))
    .where(where)
    .orderBy(...(params.byCategory ? [asc(runbooks.category)] : []), desc(runbooks.updatedAt), desc(runbooks.id))
    .limit(limit)
    .offset(offset));
}

/** Asked for by the page and by its tab title, read once. */
export const getRunbook = cache(async (slug: string) => {
  const rows = await db
    .select({
      runbook: runbooks,
      authorName: users.name,
    })
    .from(runbooks)
    .leftJoin(users, eq(users.id, runbooks.authorId))
    .where(eq(runbooks.slug, slug))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const [revisions, runHistory] = await Promise.all([
    db
      .select({ id: runbookRevisions.id, version: runbookRevisions.version, note: runbookRevisions.note, editorName: runbookRevisions.editorName, createdAt: runbookRevisions.createdAt })
      .from(runbookRevisions)
      .where(eq(runbookRevisions.runbookId, row.runbook.id))
      .orderBy(desc(runbookRevisions.version))
      .limit(30),
    db
      .select({
        id: runs.id,
        status: runs.status,
        startedAt: runs.startedAt,
        completedAt: runs.completedAt,
        startedByName: runs.startedByName,
        steps: runs.steps,
      })
      .from(runs)
      .where(eq(runs.runbookId, row.runbook.id))
      // The run in progress comes first, however many have been finished since it began.
      .orderBy(sql`(${runs.status} = 'running') desc`, desc(runs.startedAt))
      .limit(5),
  ]);

  return { ...row, revisions, runHistory };
});

export async function getRunbookRevision(runbookId: number, version: number) {
  if (!isId(version)) return null;
  const [row] = await db.select().from(runbookRevisions).where(and(eq(runbookRevisions.runbookId, runbookId), eq(runbookRevisions.version, version))).limit(1);
  return row ?? null;
}

const ACTIVITY_PAGE = 100;

/** One page of the audit trail, newest first. `before` is the id the previous page ended on. */
export async function listActivity(params: { q?: string; actor?: string; entity?: string; before?: string }, size = ACTIVITY_PAGE) {
  const before = Number(params.before);
  const actorId = Number(params.actor);
  const rows = await db
    .select({ entry: activityLog, accent: users.accent })
    .from(activityLog)
    .leftJoin(users, eq(users.id, activityLog.actorId))
    .where(
      and(
        params.q ? or(ilike(activityLog.summary, like(params.q)), ilike(activityLog.actorName, like(params.q))) : undefined,
        params.actor === "system" ? isNull(activityLog.actorId) : Number.isInteger(actorId) && actorId > 0 ? eq(activityLog.actorId, actorId) : undefined,
        params.entity ? eq(activityLog.entity, params.entity) : undefined,
        Number.isInteger(before) && before > 0 ? lt(activityLog.id, before) : undefined,
      ),
    )
    .orderBy(desc(activityLog.id))
    .limit(size + 1);
  return { rows: rows.slice(0, size), next: rows.length > size ? rows[size - 1]!.entry.id : null };
}

/** When a reminder is next due: a snoozed one waits for its new time. */
export const ringsAt = sql<Date>`coalesce(${reminders.snoozedUntil}, ${reminders.dueAt})`.mapWith(reminders.dueAt);

export async function listReminders(userId: number, openSlice: Slice = {}, doneSlice: Slice = {}) {
  const isOpen = and(eq(reminders.userId, userId), isNull(reminders.doneAt));
  const isDone = and(eq(reminders.userId, userId), isNotNull(reminders.doneAt));
  const [open, done] = await Promise.all([
    paged(openSlice, db.select({ total: count() }).from(reminders).where(isOpen), (limit, offset) => db
      .select({
        id: reminders.id,
        title: reminders.title,
        notes: reminders.notes,
        dueAt: reminders.dueAt,
        channelId: reminders.channelId,
        notifiedAt: reminders.notifiedAt,
        snoozedUntil: reminders.snoozedUntil,
        ownerName: users.name,
      })
      .from(reminders)
      .innerJoin(users, eq(users.id, reminders.userId))
      .where(isOpen)
      .orderBy(ringsAt, reminders.id)
      .limit(limit)
      .offset(offset)),
    paged(doneSlice, db.select({ total: count() }).from(reminders).where(isDone), (limit, offset) => db
      .select({
        id: reminders.id,
        title: reminders.title,
        dueAt: reminders.dueAt,
        doneAt: reminders.doneAt,
      })
      .from(reminders)
      .where(isDone)
      .orderBy(desc(reminders.doneAt), desc(reminders.id))
      .limit(limit)
      .offset(offset)),
  ]);
  return { open, done };
}

export async function listTeam() {
  return db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      team: users.team,
      accent: users.accent,
      active: users.active,
      totpEnabled: users.totpEnabled,
      lastSeenAt: users.lastSeenAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(users.role, users.name);
}

export async function listRunbookCategories() {
  const rows = await db.selectDistinct({ category: runbooks.category }).from(runbooks).orderBy(runbooks.category);
  return rows.map((row) => row.category);
}
