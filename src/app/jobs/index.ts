/* eslint-disable no-console */
import cron from 'node-cron';
import { Types } from 'mongoose';
import config from '../config';
import Reminder, { MedicationIntake } from '../modules/reminder/reminder.model';
import Appointment from '../modules/appointment/appointment.model';
import Insurance from '../modules/insurance/insurance.model';
import NotificationService from '../modules/notification/notification.service';
import { fanOut } from '../modules/notification/notification.dispatch';
import { atTime, nowTz, tz, tzDateString } from '../utils/time';

const MISSED_AFTER_MS = 2 * 60 * 60 * 1000; // a dose not confirmed within 2h is MISSED
const INSURANCE_OFFSETS = [30, 7, 1];

type TRecipient = Parameters<typeof fanOut>[0][number];

/** runs async jobs in small parallel groups */
const inChunks = async <T>(items: T[], size: number, fn: (item: T) => Promise<unknown>) => {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
};

/** guards against a job overlapping with its previous run */
const guarded = (name: string, fn: () => Promise<void>) => {
  let running = false;
  return async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } catch (error) {
      console.error(`[job:${name}]`, error);
    } finally {
      running = false;
    }
  };
};

const recipientLookup = (localField: string) => [
  {
    $lookup: {
      from: 'users',
      localField,
      foreignField: '_id',
      as: 'recipient',
      pipeline: [{ $match: { isBlocked: false } }, { $project: { language: 1, playerIds: 1, notificationPreferences: 1 } }],
    },
  },
  { $set: { recipient: { $first: '$recipient' } } },
  { $match: { recipient: { $ne: null } } },
];

/* ---------------- medication reminders (every minute) ---------------- */
export const runMedicationReminders = async () => {
  const now = nowTz();
  const hhmm = now.format('HH:mm');
  const day = tzDateString();
  const dayDate = new Date(day);
  const minuteStart = now.startOf('minute').toDate();

  const due = await Reminder.aggregate([
    {
      $match: {
        isActive: true,
        times: hhmm,
        startDate: { $lte: dayDate },
        endDate: { $gte: dayDate },
        $and: [
          {
            $or: [
              { schedule: 'Daily' },
              { schedule: 'Weekly', 'scheduleMeta.dayOfWeek': now.day() },
              { schedule: 'Monthly', 'scheduleMeta.dayOfMonth': now.date() },
            ],
          },
          { $or: [{ lastNotifiedAt: { $exists: false } }, { lastNotifiedAt: { $lt: minuteStart } }] },
        ],
      },
    },
    ...recipientLookup('user'),
    { $project: { pillName: 1, dosage: 1, instructions: 1, normalUserId: 1, recipient: 1 } },
  ]);
  if (!due.length) return;

  const scheduledAt = atTime(day, hhmm);
  await Promise.all([
    Reminder.updateMany({ _id: { $in: due.map((r) => r._id) } }, { $set: { lastNotifiedAt: minuteStart } }),
    // pending dose entries -> become TAKEN / SKIPPED by the user or MISSED automatically
    MedicationIntake.insertMany(
      due.map((r) => ({ reminderId: r._id, normalUserId: r.normalUserId, scheduledAt, status: 'PENDING' })),
      { ordered: false },
    ).catch((e) => {
      if (e?.code !== 11000 && !e?.writeErrors) throw e;
    }),
  ]);

  await inChunks(due, 20, (r) =>
    fanOut([r.recipient as TRecipient], {
      type: 'MEDICATION',
      template: 'MEDICATION_REMINDER',
      params: { pill: r.pillName, dosage: r.dosage, instructions: r.instructions },
      data: { reminderId: String(r._id), scheduledAt: scheduledAt.toISOString() },
      preference: 'reminders',
    }),
  );
};

export const markMissedDoses = async () => {
  await MedicationIntake.updateMany(
    { status: 'PENDING', scheduledAt: { $lt: new Date(Date.now() - MISSED_AFTER_MS) } },
    { $set: { status: 'MISSED' } },
  );
};

/* ---------------- appointment reminders (24h before) ---------------- */
export const runAppointmentReminders = async () => {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 3600 * 1000);
  const due = await Appointment.aggregate([
    { $match: { isActive: true, reminderSentAt: { $exists: false }, appointmentDateTime: { $gt: now, $lte: in24h } } },
    { $lookup: { from: 'normalusers', localField: 'normalUserId', foreignField: '_id', as: 'patient', pipeline: [{ $project: { user: 1 } }] } },
    { $lookup: { from: 'providers', localField: 'providerId', foreignField: '_id', as: 'provider', pipeline: [{ $project: { fullName: 1, displayName: 1 } }] } },
    { $set: { patientUser: { $first: '$patient.user' }, provider: { $first: '$provider' } } },
    ...recipientLookup('patientUser'),
    { $project: { appointmentDateTime: 1, provider: 1, recipient: 1 } },
  ]);
  if (!due.length) return;
  await Appointment.updateMany({ _id: { $in: due.map((a) => a._id) } }, { $set: { reminderSentAt: now } });
  await inChunks(due, 20, (a) =>
    fanOut([a.recipient as TRecipient], {
      type: 'APPOINTMENT',
      template: 'APPOINTMENT_UPCOMING',
      params: {
        provider: a.provider?.displayName || a.provider?.fullName || '',
        date: tz(a.appointmentDateTime).format('DD/MM/YYYY HH:mm'),
      },
      data: { appointmentId: String(a._id) },
      preference: 'appointments',
    }),
  );
};

/* ---------------- insurance expiry (daily) ---------------- */
export const runInsuranceReminders = async () => {
  const today = new Date(tzDateString());
  const limit = new Date(today.getTime() + (Math.max(...INSURANCE_OFFSETS) + 1) * 24 * 3600 * 1000);
  const candidates = await Insurance.aggregate([
    {
      $match: {
        reminderEnabled: true,
        expiryDate: { $gte: today, $lt: limit },
        'expiryRemindersSent.2': { $exists: false }, // not every offset sent yet
      },
    },
    ...recipientLookup('user'),
    { $project: { name: 1, expiryDate: 1, expiryRemindersSent: 1, recipient: 1 } },
  ]);

  const toSend: { doc: (typeof candidates)[number]; days: number; markOffsets: number[] }[] = [];
  for (const doc of candidates) {
    const days = Math.round((new Date(tzDateString(doc.expiryDate)).getTime() - today.getTime()) / (24 * 3600 * 1000));
    const sent: number[] = doc.expiryRemindersSent ?? [];
    // offsets already reached (catch-up if the server was down on the exact day)
    const reached = INSURANCE_OFFSETS.filter((o) => days <= o && !sent.includes(o));
    if (reached.length) toSend.push({ doc, days, markOffsets: reached });
  }
  if (!toSend.length) return;

  await Insurance.bulkWrite(
    toSend.map((t) => ({
      updateOne: {
        filter: { _id: t.doc._id as Types.ObjectId },
        update: { $addToSet: { expiryRemindersSent: { $each: t.markOffsets } } },
      },
    })),
  );
  await inChunks(toSend, 20, (t) =>
    fanOut([t.doc.recipient as TRecipient], {
      type: 'INSURANCE',
      template: 'INSURANCE_EXPIRING',
      params: { name: t.doc.name, days: t.days, date: tz(t.doc.expiryDate).format('DD/MM/YYYY') },
      data: { insuranceId: String(t.doc._id) },
      preference: 'insurance',
    }),
  );
};

/** NOTE: run a single API instance (or move jobs to one worker) to avoid duplicate pushes */
const startSchedulers = () => {
  const opts = { timezone: config.timezone };
  cron.schedule('* * * * *', guarded('medication', runMedicationReminders), opts);
  cron.schedule('* * * * *', guarded('campaigns', NotificationService.dispatchDueCampaigns), opts);
  cron.schedule('*/10 * * * *', guarded('missed-doses', markMissedDoses), opts);
  cron.schedule('*/10 * * * *', guarded('appointments', runAppointmentReminders), opts);
  cron.schedule('0 9 * * *', guarded('insurance', runInsuranceReminders), opts);
  console.log(`Schedulers started (timezone ${config.timezone})`);
};

export default startSchedulers;
