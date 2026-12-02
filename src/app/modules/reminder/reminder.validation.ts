import { z } from 'zod';
import { REMINDER_SCHEDULES } from './reminder.model';

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const fields = {
  pillName: z.string().trim().min(1).max(100),
  dosage: z.union([z.string(), z.number()]).transform(String).pipe(z.string().trim().min(1).max(50)),
  schedule: z.enum(REMINDER_SCHEDULES),
  times: z
    .array(z.string().regex(timeRegex, 'Invalid time format (HH:mm)'))
    .min(1, 'At least one time is required')
    .max(12)
    .transform((t) => Array.from(new Set(t)).sort()),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  instructions: z.string().trim().max(500),
  assignedTo: z.string().trim().max(100),
  isActive: z.boolean(),
  scheduleMeta: z.object({
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    dayOfMonth: z.number().int().min(1).max(31).optional(),
  }),
};

const checkSchedule = (v: { schedule?: string; scheduleMeta?: { dayOfWeek?: number; dayOfMonth?: number } }, ctx: z.RefinementCtx) => {
  if (v.schedule === 'Weekly' && v.scheduleMeta?.dayOfWeek === undefined) {
    ctx.addIssue({ code: 'custom', path: ['scheduleMeta', 'dayOfWeek'], message: 'dayOfWeek is required for Weekly reminders' });
  }
  if (v.schedule === 'Monthly' && v.scheduleMeta?.dayOfMonth === undefined) {
    ctx.addIssue({ code: 'custom', path: ['scheduleMeta', 'dayOfMonth'], message: 'dayOfMonth is required for Monthly reminders' });
  }
};

export const createReminderSchema = z.object({
  body: z
    .object({
      ...fields,
      instructions: fields.instructions.optional(),
      assignedTo: fields.assignedTo.default('SELF'),
      isActive: fields.isActive.default(true),
      scheduleMeta: fields.scheduleMeta.optional(),
    })
    .superRefine((v, ctx) => {
      checkSchedule(v, ctx);
      if (v.endDate < v.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'endDate must be after startDate' });
    }),
});

export const updateReminderSchema = z.object({
  body: z.object(fields).partial().superRefine(checkSchedule),
});

export const intakeSchema = z.object({
  body: z.object({
    scheduledAt: z.coerce.date(),
    status: z.enum(['TAKEN', 'SKIPPED', 'MISSED']),
    note: z.string().trim().max(300).optional(),
  }),
});

export default { createReminderSchema, updateReminderSchema, intakeSchema };
