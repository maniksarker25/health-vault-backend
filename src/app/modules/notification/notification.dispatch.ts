/* eslint-disable no-console */
import { Types } from 'mongoose';
import Notification, { TNotificationType } from './notification.model';
import { User } from '../user/user.model';
import { USER_ROLE } from '../user/user.const';
import { TNotificationPreferences } from '../user/user.interface';
import { getIO, userRoom } from '../../socket/socket';
import { sendPush } from '../../helper/sendPushNotification';
import { normalizeLanguage, render, TLanguage, TTemplateKey } from '../../utils/i18n';

type TRecipient = {
  _id: Types.ObjectId;
  language?: string;
  playerIds?: string[];
  notificationPreferences?: Partial<TNotificationPreferences>;
};

type TContent =
  | { template: TTemplateKey; params?: Record<string, string | number | undefined> }
  | { title: string; message: string };

export type TNotifyOptions = {
  type: TNotificationType;
  data?: Record<string, unknown>;
  /** preference that can switch the push off (in-app is always stored) */
  preference?: keyof TNotificationPreferences;
  push?: boolean;
  campaignId?: Types.ObjectId;
} & TContent;

const RECIPIENT_FIELDS = '_id language playerIds notificationPreferences';

/**
 * Core fan-out. For already loaded recipients:
 * 1 insertMany + in-memory socket emits + 1 push request per language.
 */
export const fanOut = async (recipients: TRecipient[], opts: TNotifyOptions) => {
  if (!recipients.length) return 0;

  const byLang: Record<TLanguage, { title: string; message: string; players: string[] }> = {
    en: { title: '', message: '', players: [] },
    el: { title: '', message: '', players: [] },
  };
  for (const lang of ['en', 'el'] as TLanguage[]) {
    const c = 'template' in opts ? render(opts.template, lang, opts.params) : { title: opts.title, message: opts.message };
    byLang[lang].title = c.title;
    byLang[lang].message = c.message;
  }

  const docs = recipients.map((r) => {
    const lang = normalizeLanguage(r.language);
    const pushAllowed =
      opts.push !== false &&
      (!opts.preference || r.notificationPreferences?.[opts.preference] !== false);
    if (pushAllowed && r.playerIds?.length) byLang[lang].players.push(...r.playerIds);
    return {
      user: r._id,
      type: opts.type,
      title: byLang[lang].title,
      message: byLang[lang].message,
      data: opts.data ?? {},
      isRead: false,
      campaignId: opts.campaignId,
    };
  });

  const inserted = await Notification.insertMany(docs, { ordered: false });

  const io = getIO();
  if (io) {
    for (const n of inserted) io.to(userRoom(String(n.user))).emit('notification', n.toObject());
  }

  await Promise.all(
    (['en', 'el'] as TLanguage[]).map((lang) =>
      sendPush(byLang[lang].players, byLang[lang].title, byLang[lang].message, opts.data ?? {}, lang),
    ),
  );
  return inserted.length;
};

/** notify specific users (User._id values) */
export const notifyUsers = async (
  userIds: (string | Types.ObjectId | undefined | null)[],
  opts: TNotifyOptions,
) => {
  const ids = Array.from(new Set(userIds.filter(Boolean).map(String))).map(
    (id) => new Types.ObjectId(id),
  );
  if (!ids.length) return 0;
  try {
    const recipients = await User.find({ _id: { $in: ids }, isBlocked: false })
      .select(RECIPIENT_FIELDS)
      .lean<TRecipient[]>();
    return await fanOut(recipients, opts);
  } catch (error) {
    // notifications must never break the business action that triggered them
    console.error('[notify] failed:', error);
    return 0;
  }
};

/** notify every admin account */
export const notifyAdmins = async (opts: TNotifyOptions) => {
  try {
    const admins = await User.find({ role: USER_ROLE.ADMIN, isBlocked: false })
      .select(RECIPIENT_FIELDS)
      .lean<TRecipient[]>();
    return await fanOut(admins, opts);
  } catch (error) {
    console.error('[notify] admins failed:', error);
    return 0;
  }
};

/** notify by profile ids (NormalUser / Provider _id) – resolves users in one query */
export const notifyProfiles = async (
  profileIds: (string | Types.ObjectId | undefined | null)[],
  opts: TNotifyOptions,
) => {
  const ids = Array.from(new Set(profileIds.filter(Boolean).map(String)));
  if (!ids.length) return 0;
  try {
    const recipients = await User.find({ profileId: { $in: ids }, isBlocked: false })
      .select(RECIPIENT_FIELDS)
      .lean<TRecipient[]>();
    return await fanOut(recipients, opts);
  } catch (error) {
    console.error('[notify] profiles failed:', error);
    return 0;
  }
};

export const RECIPIENT_SELECT = RECIPIENT_FIELDS;
