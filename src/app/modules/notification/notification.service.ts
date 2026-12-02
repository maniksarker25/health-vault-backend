/* eslint-disable no-console */
import { StatusCodes } from 'http-status-codes';
import { Types } from 'mongoose';
import AppError from '../../errors/AppError';
import Notification, { NotificationCampaign } from './notification.model';
import { fanOut, RECIPIENT_SELECT } from './notification.dispatch';
import { User } from '../user/user.model';
import { USER_ROLE } from '../user/user.const';
import { getPagination, buildMeta, readFacet, facetPage, searchRegex } from '../../utils/pagination';
import { toObjectId } from '../../utils/objectId';
import { getIO, roleRoom } from '../../socket/socket';

/* ---------------- in-app notifications (every role) ---------------- */

const getMyNotifications = async (userId: string, query: Record<string, unknown>) => {
  const p = getPagination(query, 20);
  const user = toObjectId(userId);
  const filter: Record<string, unknown> = { user };
  if (query.isRead === 'true') filter.isRead = true;
  if (query.isRead === 'false') filter.isRead = false;
  if (typeof query.type === 'string') filter.type = query.type;

  const [data, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user, isRead: false }),
  ]);
  return { meta: { ...buildMeta(p, total), unreadCount }, data };
};

const getUnreadCount = async (userId: string) => ({
  unreadCount: await Notification.countDocuments({ user: toObjectId(userId), isRead: false }),
});

const markAllRead = async (userId: string) => {
  const res = await Notification.updateMany(
    { user: toObjectId(userId), isRead: false },
    { $set: { isRead: true } },
  );
  getIO()?.to(userId).emit('notification-count', { unreadCount: 0 });
  return { modified: res.modifiedCount };
};

const markOneRead = async (userId: string, id: string) => {
  const result = await Notification.findOneAndUpdate(
    { _id: toObjectId(id), user: toObjectId(userId) },
    { $set: { isRead: true } },
    { new: true },
  ).lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Notification not found');
  return result;
};

const deleteNotification = async (userId: string, id: string) => {
  const result = await Notification.findOneAndDelete({
    _id: toObjectId(id),
    user: toObjectId(userId),
  }).lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Notification not found');
  return result;
};

/* ---------------- admin push campaigns ---------------- */

type TCampaignPayload = {
  title: string;
  message: string;
  audience: 'ALL' | 'NORMALUSER' | 'PROVIDER' | 'CUSTOM';
  userIds?: string[];
  scheduledAt?: string | Date;
};

const createCampaign = async (adminUserId: string, payload: TCampaignPayload) => {
  if (payload.audience === 'CUSTOM' && !payload.userIds?.length) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'userIds are required for a CUSTOM audience');
  }
  const scheduledAt = payload.scheduledAt ? new Date(payload.scheduledAt) : new Date();
  if (payload.scheduledAt && scheduledAt.getTime() < Date.now() - 60 * 1000) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'scheduledAt must be in the future');
  }
  const campaign = await NotificationCampaign.create({
    title: payload.title,
    message: payload.message,
    audience: payload.audience,
    userIds: payload.audience === 'CUSTOM' ? (payload.userIds ?? []).map((id) => toObjectId(id, 'userId')) : [],
    scheduledAt,
    createdBy: toObjectId(adminUserId),
  });
  // "send now" campaigns go out immediately, scheduled ones via the cron job
  if (!payload.scheduledAt || scheduledAt.getTime() <= Date.now()) {
    await dispatchCampaign(campaign._id);
    return NotificationCampaign.findById(campaign._id).lean();
  }
  return campaign;
};

const BATCH = 1000;

/** sends a campaign. Atomic status switch guarantees it is sent only once. */
const dispatchCampaign = async (campaignId: Types.ObjectId) => {
  const campaign = await NotificationCampaign.findOneAndUpdate(
    { _id: campaignId, status: 'SCHEDULED' },
    { $set: { status: 'SENDING' } },
    { new: true },
  );
  if (!campaign) return;

  try {
    const filter: Record<string, unknown> = { isBlocked: false, isVerifyEmailOTPVerified: true };
    if (campaign.audience === 'ALL') filter.role = { $in: [USER_ROLE.NORMALUSER, USER_ROLE.PROVIDER] };
    else if (campaign.audience === 'CUSTOM') filter._id = { $in: campaign.userIds };
    else filter.role = campaign.audience;

    let sent = 0;
    let batch: Parameters<typeof fanOut>[0] = [];
    const cursor = User.find(filter).select(RECIPIENT_SELECT).lean().cursor({ batchSize: BATCH });
    const opts = {
      type: 'GENERAL' as const,
      title: campaign.title,
      message: campaign.message,
      preference: 'general' as const,
      campaignId: campaign._id,
      data: { campaignId: String(campaign._id) },
    };
    for await (const u of cursor) {
      batch.push(u as (typeof batch)[number]);
      if (batch.length >= BATCH) {
        sent += await fanOut(batch, opts);
        batch = [];
      }
    }
    if (batch.length) sent += await fanOut(batch, opts);

    await NotificationCampaign.updateOne(
      { _id: campaign._id },
      { $set: { status: 'SENT', sentAt: new Date(), recipientCount: sent } },
    );
    getIO()?.to(roleRoom(USER_ROLE.ADMIN)).emit('campaign-sent', { _id: campaign._id, recipientCount: sent });
  } catch (error) {
    console.error('[campaign] failed', error);
    await NotificationCampaign.updateOne(
      { _id: campaign._id },
      { $set: { status: 'FAILED', error: (error as Error).message } },
    );
  }
};

/** called every minute by the scheduler */
const dispatchDueCampaigns = async () => {
  const due = await NotificationCampaign.find({ status: 'SCHEDULED', scheduledAt: { $lte: new Date() } })
    .select('_id')
    .sort({ scheduledAt: 1 })
    .limit(20)
    .lean();
  for (const c of due) await dispatchCampaign(c._id); // sequential on purpose (rate limits)
};

const getCampaigns = async (query: Record<string, unknown>) => {
  const p = getPagination(query);
  const match: Record<string, unknown> = {};
  if (typeof query.status === 'string') match.status = query.status;
  const rx = searchRegex(query.searchTerm ?? query.search);
  if (rx) match.$or = [{ title: rx }, { message: rx }];

  const agg = await NotificationCampaign.aggregate([
    { $match: match },
    { $sort: { scheduledAt: -1 } },
    facetPage(p),
  ]);
  return readFacet(agg, p);
};

const updateCampaign = async (id: string, payload: Partial<TCampaignPayload>) => {
  const update: Record<string, unknown> = {};
  if (payload.title) update.title = payload.title;
  if (payload.message) update.message = payload.message;
  if (payload.scheduledAt) {
    const d = new Date(payload.scheduledAt);
    if (d.getTime() < Date.now()) throw new AppError(StatusCodes.BAD_REQUEST, 'scheduledAt must be in the future');
    update.scheduledAt = d;
  }
  const result = await NotificationCampaign.findOneAndUpdate(
    { _id: toObjectId(id), status: 'SCHEDULED' },
    { $set: update },
    { new: true, runValidators: true },
  ).lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Scheduled campaign not found');
  return result;
};

const cancelCampaign = async (id: string) => {
  const result = await NotificationCampaign.findOneAndUpdate(
    { _id: toObjectId(id), status: 'SCHEDULED' },
    { $set: { status: 'CANCELLED' } },
    { new: true },
  ).lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Only scheduled campaigns can be cancelled');
  return result;
};

const deleteCampaign = async (id: string) => {
  const result = await NotificationCampaign.findOneAndDelete({
    _id: toObjectId(id),
    status: { $ne: 'SENDING' },
  }).lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Campaign not found');
  return result;
};

const NotificationService = {
  getMyNotifications,
  getUnreadCount,
  markAllRead,
  markOneRead,
  deleteNotification,
  createCampaign,
  dispatchDueCampaigns,
  getCampaigns,
  updateCampaign,
  cancelCampaign,
  deleteCampaign,
};
export default NotificationService;
