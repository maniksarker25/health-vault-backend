import { model, Schema, Types } from 'mongoose';

export interface ISupportConversation {
  _id?: Types.ObjectId;
  user: Types.ObjectId;
  role: string;
  status: 'OPEN' | 'CLOSED';
  lastMessage?: string;
  lastMessageAt?: Date;
  unreadByAdmin: number;
  unreadByUser: number;
}

const conversationSchema = new Schema<ISupportConversation>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    role: { type: String, required: true },
    status: { type: String, enum: ['OPEN', 'CLOSED'], default: 'OPEN' },
    lastMessage: { type: String },
    lastMessageAt: { type: Date },
    unreadByAdmin: { type: Number, default: 0 },
    unreadByUser: { type: Number, default: 0 },
  },
  { timestamps: true },
);
conversationSchema.index({ status: 1, lastMessageAt: -1 });

export const SupportConversation = model<ISupportConversation>('SupportConversation', conversationSchema);

export interface ISupportMessage {
  _id?: Types.ObjectId;
  conversation: Types.ObjectId;
  sender: Types.ObjectId;
  senderRole: string;
  text: string;
  createdAt?: Date;
}

const messageSchema = new Schema<ISupportMessage>(
  {
    conversation: { type: Schema.Types.ObjectId, ref: 'SupportConversation', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: true },
);
messageSchema.index({ conversation: 1, createdAt: -1 });

export const SupportMessage = model<ISupportMessage>('SupportMessage', messageSchema);
