import { model, Schema, Types } from 'mongoose';

export const NOTIFICATION_TYPES = [
  'APPOINTMENT',
  'MEDICATION',
  'INSURANCE',
  'PROVIDER',
  'DOCUMENT',
  'SOS',
  'SUPPORT',
  'GENERAL',
] as const;
export type TNotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification {
  user: Types.ObjectId;
  type: TNotificationType;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  campaignId?: Types.ObjectId;
  createdAt?: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, default: 'GENERAL' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    data: { type: Schema.Types.Mixed, default: {} },
    isRead: { type: Boolean, default: false },
    campaignId: { type: Schema.Types.ObjectId, ref: 'NotificationCampaign' },
  },
  { timestamps: true },
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, isRead: 1 });
// in-app notifications are kept for one year
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 3600 });

const Notification = model<INotification>('Notification', notificationSchema);
export default Notification;

/* ---------------- admin push campaigns ---------------- */
export const CAMPAIGN_AUDIENCE = ['ALL', 'NORMALUSER', 'PROVIDER', 'CUSTOM'] as const;
export const CAMPAIGN_STATUS = ['SCHEDULED', 'SENDING', 'SENT', 'CANCELLED', 'FAILED'] as const;

export interface INotificationCampaign {
  title: string;
  message: string;
  audience: (typeof CAMPAIGN_AUDIENCE)[number];
  userIds: Types.ObjectId[];
  scheduledAt: Date;
  status: (typeof CAMPAIGN_STATUS)[number];
  sentAt?: Date;
  recipientCount: number;
  error?: string;
  createdBy: Types.ObjectId;
}

const campaignSchema = new Schema<INotificationCampaign>(
  {
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    audience: { type: String, enum: CAMPAIGN_AUDIENCE, required: true },
    userIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    scheduledAt: { type: Date, required: true },
    status: { type: String, enum: CAMPAIGN_STATUS, default: 'SCHEDULED' },
    sentAt: { type: Date },
    recipientCount: { type: Number, default: 0 },
    error: { type: String },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
campaignSchema.index({ status: 1, scheduledAt: 1 });

export const NotificationCampaign = model<INotificationCampaign>(
  'NotificationCampaign',
  campaignSchema,
);
