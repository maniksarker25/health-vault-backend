import { StatusCodes } from 'http-status-codes';
import AppError from '../../errors/AppError';
import Reminder, { IReminder, MedicationIntake } from './reminder.model';
import { toObjectId } from '../../utils/objectId';
import { getPagination, readFacet } from '../../utils/pagination';
import { atTime, nowTz, toDateOnly, tz, tzDateString } from '../../utils/time';
import unlinkFile from '../../utils/unLinkFile';

type TOwner = { userId: string; profileId: string };

const normalizeDates = (p: Partial<IReminder>) => {
  if (p.startDate) p.startDate = toDateOnly(p.startDate);
  if (p.endDate) p.endDate = toDateOnly(p.endDate);
  if (p.times) p.timesPerDay = p.times.length;
  return p;
};

const createReminder = async (owner: TOwner, payload: Partial<IReminder>, prescription?: string) => {
  return Reminder.create({
    ...normalizeDates(payload),
    prescription_file: prescription,
    normalUserId: toObjectId(owner.profileId),
    user: toObjectId(owner.userId),
  });
};

const getMyReminders = async (profileId: string, query: Record<string, unknown>) => {
  const filter: Record<string, unknown> = { normalUserId: toObjectId(profileId) };
  if (query.isActive === 'true') filter.isActive = true;
  if (query.isActive === 'false') filter.isActive = false;
  if (query.status === 'current') filter.endDate = { $gte: toDateOnly(new Date()) };
  if (query.status === 'ended') filter.endDate = { $lt: toDateOnly(new Date()) };
  return Reminder.find(filter).sort({ isActive: -1, createdAt: -1 }).lean();
};

const getOwned = async (profileId: string, id: string) => {
  const reminder = await Reminder.findOne({ _id: toObjectId(id), normalUserId: toObjectId(profileId) });
  if (!reminder) throw new AppError(StatusCodes.NOT_FOUND, 'Reminder not found');
  return reminder;
};

const updateReminder = async (profileId: string, id: string, payload: Partial<IReminder>, prescription?: string) => {
  const reminder = await getOwned(profileId, id);
  const previousFile = reminder.prescription_file;
  Object.assign(reminder, normalizeDates(payload));
  if (prescription) reminder.prescription_file = prescription;
  if (reminder.endDate < reminder.startDate) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'endDate must be after startDate');
  }
  await reminder.save();
  if (prescription && previousFile) unlinkFile(previousFile);
  return reminder;
};

const deleteReminder = async (profileId: string, id: string) => {
  const reminder = await getOwned(profileId, id);
  await Promise.all([reminder.deleteOne(), MedicationIntake.deleteMany({ reminderId: reminder._id })]);
  unlinkFile(reminder.prescription_file);
  return { _id: reminder._id };
};

/* ---------------- adherence ---------------- */

const isDueOn = (r: Pick<IReminder, 'schedule' | 'scheduleMeta'>, day: ReturnType<typeof tz>) => {
  if (r.schedule === 'Daily') return true;
  if (r.schedule === 'Weekly') return r.scheduleMeta?.dayOfWeek === day.day();
  return r.scheduleMeta?.dayOfMonth === day.date();
};

/** mark a dose as taken / skipped (idempotent upsert) */
const recordIntake = async (
  profileId: string,
  reminderId: string,
  payload: { scheduledAt: Date; status: 'TAKEN' | 'SKIPPED' | 'MISSED'; note?: string },
) => {
  const reminder = await getOwned(profileId, reminderId);
  const scheduledAt = new Date(payload.scheduledAt);
  scheduledAt.setSeconds(0, 0);
  const local = tz(scheduledAt);
  const day = toDateOnly(scheduledAt);
  if (!reminder.times.includes(local.format('HH:mm')) || day < reminder.startDate || day > reminder.endDate) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'scheduledAt does not match this reminder schedule');
  }
  if (scheduledAt.getTime() > Date.now() + 60 * 60 * 1000) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'You cannot record a dose more than 1 hour in advance');
  }
  return MedicationIntake.findOneAndUpdate(
    { reminderId: reminder._id, scheduledAt },
    {
      $set: {
        status: payload.status,
        note: payload.note,
        takenAt: payload.status === 'TAKEN' ? new Date() : undefined,
      },
      $setOnInsert: { normalUserId: reminder.normalUserId },
    },
    { new: true, upsert: true, runValidators: true },
  ).lean();
};

/** adherence summary + per medicine breakdown + paginated history in one aggregation */
const getAdherence = async (profileId: string, query: Record<string, unknown>) => {
  const p = getPagination(query, 20);
  const to = query.to ? new Date(String(query.to)) : new Date();
  const from = query.from ? new Date(String(query.from)) : new Date(to.getTime() - 30 * 24 * 3600 * 1000);
  const match: Record<string, unknown> = {
    normalUserId: toObjectId(profileId),
    scheduledAt: { $gte: from, $lte: to },
  };
  if (typeof query.reminderId === 'string') match.reminderId = toObjectId(query.reminderId, 'reminderId');

  const rate = {
    $cond: [
      { $gt: [{ $add: ['$taken', '$missed', '$skipped'] }, 0] },
      { $round: [{ $multiply: [{ $divide: ['$taken', { $add: ['$taken', '$missed', '$skipped'] }] }, 100] }, 1] },
      null,
    ],
  };
  const counters = {
    taken: { $sum: { $cond: [{ $eq: ['$status', 'TAKEN'] }, 1, 0] } },
    missed: { $sum: { $cond: [{ $eq: ['$status', 'MISSED'] }, 1, 0] } },
    skipped: { $sum: { $cond: [{ $eq: ['$status', 'SKIPPED'] }, 1, 0] } },
    pending: { $sum: { $cond: [{ $eq: ['$status', 'PENDING'] }, 1, 0] } },
  };

  const [res] = await MedicationIntake.aggregate([
    { $match: match },
    {
      $facet: {
        summary: [{ $group: { _id: null, ...counters } }, { $project: { _id: 0, taken: 1, missed: 1, skipped: 1, pending: 1, adherenceRate: rate } }],
        byReminder: [
          { $group: { _id: '$reminderId', ...counters } },
          { $lookup: { from: 'reminders', localField: '_id', foreignField: '_id', as: 'reminder', pipeline: [{ $project: { pillName: 1, dosage: 1 } }] } },
          { $set: { reminder: { $first: '$reminder' } } },
          { $project: { _id: 0, reminderId: '$_id', pillName: '$reminder.pillName', dosage: '$reminder.dosage', taken: 1, missed: 1, skipped: 1, pending: 1, adherenceRate: rate } },
          { $sort: { pillName: 1 } },
        ],
        history: [
          { $sort: { scheduledAt: -1 } },
          { $skip: p.skip },
          { $limit: p.limit },
          { $lookup: { from: 'reminders', localField: 'reminderId', foreignField: '_id', as: 'reminder', pipeline: [{ $project: { pillName: 1, dosage: 1 } }] } },
          { $set: { reminder: { $first: '$reminder' } } },
        ],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  const total = res.total[0]?.count ?? 0;
  return {
    range: { from, to },
    summary: res.summary[0] ?? { taken: 0, missed: 0, skipped: 0, pending: 0, adherenceRate: null },
    byReminder: res.byReminder,
    history: readFacet([{ data: res.history, total: res.total }], p),
    totalRecords: total,
  };
};

/** today's doses with their status (2 queries, merged in memory) */
const getTodaySchedule = async (profileId: string) => {
  const now = nowTz();
  const day = tzDateString();
  const dayDate = new Date(day);
  const normalUserId = toObjectId(profileId);

  const reminders = await Reminder.find({
    normalUserId,
    isActive: true,
    startDate: { $lte: dayDate },
    endDate: { $gte: dayDate },
  })
    .select('pillName dosage times schedule scheduleMeta instructions assignedTo')
    .lean();
  const due = reminders.filter((r) => isDueOn(r, now));

  const dayStart = atTime(day, '00:00');
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600 * 1000);
  const intakes = await MedicationIntake.find({
    reminderId: { $in: due.map((r) => r._id) },
    scheduledAt: { $gte: dayStart, $lt: dayEnd },
  })
    .select('reminderId scheduledAt status')
    .lean();
  const statusOf = new Map(intakes.map((i) => [`${i.reminderId}_${i.scheduledAt.getTime()}`, i.status]));

  return due
    .flatMap((r) =>
      r.times.map((t) => {
        const scheduledAt = atTime(day, t);
        return {
          reminderId: r._id,
          pillName: r.pillName,
          dosage: r.dosage,
          instructions: r.instructions,
          assignedTo: r.assignedTo,
          time: t,
          scheduledAt,
          status: statusOf.get(`${r._id}_${scheduledAt.getTime()}`) ?? (scheduledAt < now.toDate() ? 'PENDING' : 'UPCOMING'),
        };
      }),
    )
    .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
};

const ReminderServices = {
  createReminder,
  getMyReminders,
  updateReminder,
  deleteReminder,
  recordIntake,
  getAdherence,
  getTodaySchedule,
  isDueOn,
};
export default ReminderServices;
