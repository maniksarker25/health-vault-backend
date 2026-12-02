import { StatusCodes } from 'http-status-codes';
import HealthLog, { HEALTH_METRICS, IHealthLog } from './healthLog.model';
import AppError from '../../errors/AppError';
import { toObjectId } from '../../utils/objectId';
import { getPagination, buildMeta } from '../../utils/pagination';
import config from '../../config';

const baseFilter = (profileId: string, query: Record<string, unknown>) => {
  const filter: Record<string, unknown> = { normalUserId: toObjectId(profileId) };
  const forWhom = query.forWhom;
  if (forWhom === 'SELF' || forWhom === 'FAMILY') filter.forWhom = forWhom;
  if (typeof query.familyMemberName === 'string') filter.familyMemberName = query.familyMemberName;
  const range: Record<string, Date> = {};
  if (query.from) range.$gte = new Date(String(query.from));
  if (query.to) range.$lte = new Date(String(query.to));
  if (Object.keys(range).length) filter.recordedAt = range;
  return filter;
};

const createHealthLog = async (profileId: string, payload: Partial<IHealthLog>) =>
  HealthLog.create({ ...payload, recordedAt: payload.recordedAt ?? new Date(), normalUserId: toObjectId(profileId) });

const getMyHealthLogs = async (profileId: string, query: Record<string, unknown>) => {
  const p = getPagination(query, 30);
  const filter = baseFilter(profileId, query);
  const [data, total] = await Promise.all([
    HealthLog.find(filter).sort({ recordedAt: -1 }).skip(p.skip).limit(p.limit).lean(),
    HealthLog.countDocuments(filter),
  ]);
  return { meta: buildMeta(p, total), data };
};

const getLatest = async (profileId: string, forWhom = 'SELF') =>
  HealthLog.findOne({ normalUserId: toObjectId(profileId), forWhom }).sort({ recordedAt: -1 }).lean();

/**
 * Graph data: average / min / max of every metric grouped by day, week or month.
 * Default range: last 30 days.
 */
const getTrends = async (profileId: string, query: Record<string, unknown>) => {
  const groupBy = ['day', 'week', 'month'].includes(String(query.groupBy)) ? String(query.groupBy) : 'day';
  const to = query.to ? new Date(String(query.to)) : new Date();
  const from = query.from ? new Date(String(query.from)) : new Date(to.getTime() - 30 * 24 * 3600 * 1000);
  const filter = { ...baseFilter(profileId, query), recordedAt: { $gte: from, $lte: to } };
  const requested = typeof query.metrics === 'string' ? query.metrics.split(',') : [...HEALTH_METRICS];
  const metrics = HEALTH_METRICS.filter((m) => requested.includes(m));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const groupStage: Record<string, any> = {
    _id: { $dateTrunc: { date: '$recordedAt', unit: groupBy, timezone: config.timezone, startOfWeek: 'monday' } },
    count: { $sum: 1 },
  };
  metrics.forEach((m) => {
    groupStage[`${m}Avg`] = { $avg: `$${m}` };
    groupStage[`${m}Min`] = { $min: `$${m}` };
    groupStage[`${m}Max`] = { $max: `$${m}` };
  });
  const project: Record<string, unknown> = { _id: 0, period: '$_id', count: 1 };
  metrics.forEach((m) => {
    project[m] = {
      avg: { $round: [`$${m}Avg`, 1] },
      min: `$${m}Min`,
      max: `$${m}Max`,
    };
  });

  const points = await HealthLog.aggregate([
    { $match: filter },
    { $group: groupStage as { _id: unknown } },
    { $sort: { _id: 1 } },
    { $project: project },
  ]);
  return { range: { from, to }, groupBy, metrics, points };
};

const updateHealthLog = async (profileId: string, id: string, payload: Partial<IHealthLog>) => {
  const log = await HealthLog.findOneAndUpdate(
    { _id: toObjectId(id), normalUserId: toObjectId(profileId) },
    { $set: payload },
    { new: true, runValidators: true },
  ).lean();
  if (!log) throw new AppError(StatusCodes.NOT_FOUND, 'Health log not found');
  return log;
};

const deleteHealthLog = async (profileId: string, id: string) => {
  const log = await HealthLog.findOneAndDelete({ _id: toObjectId(id), normalUserId: toObjectId(profileId) }).lean();
  if (!log) throw new AppError(StatusCodes.NOT_FOUND, 'Health log not found');
  return { _id: log._id };
};

export default { createHealthLog, getMyHealthLogs, getLatest, getTrends, updateHealthLog, deleteHealthLog };
