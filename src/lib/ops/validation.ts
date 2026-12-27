import { z } from "zod";
import { EVENT_KINDS, REPEATS, isDay } from "@/lib/calendar";
import { VISIBILITIES } from "@/lib/knowledge/options";
import { TASK_KINDS, TASK_PRIORITIES, TASK_STATUSES } from "@/lib/ops/options";

const id = z.number().int().positive();
const optionalId = id.nullable().optional();
/** Empty strings from form fields mean "not set". */
const text = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value?.trim() || null));
const instant = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const optionalInstant = instant.nullable().optional();

/* ---------------------------------------------------------------- tasks */

export const taskSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: text(10_000),
  kind: z.enum(TASK_KINDS).default("task"),
  status: z.enum(TASK_STATUSES).default("todo"),
  priority: z.enum(TASK_PRIORITIES).default("p3"),
  assigneeId: optionalId,
  dueAt: optionalInstant,
  externalRef: text(120),
});

/* ------------------------------------------------------------- calendar */

const day = z.string().refine(isDay, "Not a date");
/** Far enough for any plan, and near enough for every sum with it to work. */
const planned = instant.refine((value) => value.getUTCFullYear() >= 2000 && value.getUTCFullYear() < 2200, "Not a date");

export const eventSchema = z.object({
  title: z.string().trim().min(3).max(200),
  notes: text(10_000),
  kind: z.enum(EVENT_KINDS).default("other"),
  startsAt: planned,
  endsAt: planned,
  allDay: z.boolean().default(false),
  repeat: z.enum(REPEATS).default("none"),
  repeatUntil: day.nullable().optional(),
  alertMinutes: z.number().int().min(0).max(40_320).nullable().default(15),
  attendees: z.array(id).max(100).default([]),
  visibility: z.enum(VISIBILITIES).default("private"),
});
/** `skip` leaves one day out of a series. */
export const eventSkip = z.object({ skip: day.optional() });

/* ----------------------------------------------------------- API tokens */

export const tokenSchema = z.object({
  name: z.string().trim().min(2).max(80),
  readOnly: z.boolean().default(true),
  expiresInDays: z.number().int().min(1).max(730).nullable().default(90),
});
