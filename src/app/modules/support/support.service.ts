import { StatusCodes } from 'http-status-codes';
import { Types } from 'mongoose';
import AppError from '../../errors/AppError';
import { SupportConversation, SupportMessage } from './support.model';
import { toObjectId } from '../../utils/objectId';
import { getPagination, facetPage, readFacet, searchRegex } from '../../utils/pagination';
import { getIO, roleRoom, userRoom } from '../../socket/socket';
import { USER_ROLE } from '../user/user.const';
import { notifyUsers } from '../notification/notification.dispatch';

const MAX_PAGE = 50;

/** messages before an optional cursor (newest first, client reverses) */
const listMessages = async (conversationId: Types.ObjectId, query: Record<string, unknown>) => {
  const limit = Math.min(MAX_PAGE, Number(query.limit) || 30);
  const filter: Record<string, unknown> = { conversation: conversationId };
  if (query.before) filter.createdAt = { $lt: new Date(String(query.before)) };
  const messages = await SupportMessage.find(filter).sort({ createdAt: -1 }).limit(limit + 1).lean();
  const hasMore = messages.length > limit;
  return { messages: messages.slice(0, limit), hasMore };
};

const getOrCreateConversation = async (userId: string, role: string) =>
  SupportConversation.findOneAndUpdate(
    { user: toObjectId(userId) },
    { $setOnInsert: { role, status: 'OPEN', unreadByAdmin: 0, unreadByUser: 0 } },
    { new: true, upsert: true },
  ).lean();

/* ---------------- user side ---------------- */

const getMyConversation = async (userId: string, role: string, query: Record<string, unknown>) => {
  const conversation = await getOrCreateConversation(userId, role);
  const [page] = await Promise.all([
    listMessages(conversation!._id, query),
    // opening the chat marks admin replies as read
    conversation!.unreadByUser
      ? SupportConversation.updateOne({ _id: conversation!._id }, { $set: { unreadByUser: 0 } })
      : null,
  ]);
  return { conversation: { ...conversation, unreadByUser: 0 }, ...page };
};

const sendUserMessage = async (userId: string, role: string, text: string) => {
  const conversation = await getOrCreateConversation(userId, role);
  const message = await SupportMessage.create({
    conversation: conversation!._id,
    sender: toObjectId(userId),
    senderRole: role,
    text,
  });
  const updated = await SupportConversation.findByIdAndUpdate(
    conversation!._id,
    { $set: { lastMessage: text.slice(0, 200), lastMessageAt: message.createdAt, status: 'OPEN' }, $inc: { unreadByAdmin: 1 } },
    { new: true },
  ).lean();
  getIO()?.to(roleRoom(USER_ROLE.ADMIN)).emit('support-message', { conversation: updated, message });
  return message;
};

/* ---------------- admin side ---------------- */

const adminListConversations = async (query: Record<string, unknown>) => {
  const p = getPagination(query, 20);
  const match: Record<string, unknown> = {};
  if (query.status === 'OPEN' || query.status === 'CLOSED') match.status = query.status;
  if (query.unread === 'true') match.unreadByAdmin = { $gt: 0 };
  const rx = searchRegex(query.searchTerm ?? query.search);
  const agg = await SupportConversation.aggregate([
    { $match: { ...match, lastMessageAt: { $exists: true } } },
    { $sort: { lastMessageAt: -1 } },
    {
      $lookup: {
        from: 'users',
        localField: 'user',
        foreignField: '_id',
        as: 'account',
        pipeline: [{ $project: { fullName: 1, email: 1, phone: 1, role: 1, profileId: 1 } }],
      },
    },
    { $set: { account: { $first: '$account' } } },
    ...(rx ? [{ $match: { $or: [{ 'account.fullName': rx }, { 'account.email': rx }, { lastMessage: rx }] } }] : []),
    facetPage(p),
  ]);
  return readFacet(agg, p);
};

const adminUnreadTotal = async () => {
  const [r] = await SupportConversation.aggregate([
    { $match: { unreadByAdmin: { $gt: 0 } } },
    { $group: { _id: null, conversations: { $sum: 1 }, messages: { $sum: '$unreadByAdmin' } } },
  ]);
  return { conversations: r?.conversations ?? 0, messages: r?.messages ?? 0 };
};

const adminGetMessages = async (conversationId: string, query: Record<string, unknown>) => {
  const id = toObjectId(conversationId);
  const conversation = await SupportConversation.findByIdAndUpdate(id, { $set: { unreadByAdmin: 0 } }, { new: true })
    .populate({ path: 'user', select: 'fullName email phone role' })
    .lean();
  if (!conversation) throw new AppError(StatusCodes.NOT_FOUND, 'Conversation not found');
  return { conversation, ...(await listMessages(id, query)) };
};

const adminReply = async (adminUserId: string, conversationId: string, text: string) => {
  const id = toObjectId(conversationId);
  const exists = await SupportConversation.exists({ _id: id });
  if (!exists) throw new AppError(StatusCodes.NOT_FOUND, 'Conversation not found');
  const message = await SupportMessage.create({
    conversation: id,
    sender: toObjectId(adminUserId),
    senderRole: USER_ROLE.ADMIN,
    text,
  });
  const conversation = await SupportConversation.findByIdAndUpdate(
    id,
    { $set: { lastMessage: text.slice(0, 200), lastMessageAt: message.createdAt, status: 'OPEN', unreadByAdmin: 0 }, $inc: { unreadByUser: 1 } },
    { new: true },
  ).lean();
  const io = getIO();
  io?.to(userRoom(String(conversation!.user))).emit('support-message', { conversation, message });
  io?.to(roleRoom(USER_ROLE.ADMIN)).emit('support-message', { conversation, message });
  await notifyUsers([conversation!.user], {
    type: 'SUPPORT',
    template: 'SUPPORT_MESSAGE',
    params: { text: text.slice(0, 120) },
    data: { conversationId: String(id) },
    preference: 'general',
  });
  return message;
};

const adminSetStatus = async (conversationId: string, status: 'OPEN' | 'CLOSED') => {
  const conversation = await SupportConversation.findByIdAndUpdate(toObjectId(conversationId), { $set: { status } }, { new: true }).lean();
  if (!conversation) throw new AppError(StatusCodes.NOT_FOUND, 'Conversation not found');
  getIO()?.to(userRoom(String(conversation.user))).emit('support-status', { status });
  return conversation;
};

export default {
  getMyConversation,
  sendUserMessage,
  adminListConversations,
  adminUnreadTotal,
  adminGetMessages,
  adminReply,
  adminSetStatus,
};
