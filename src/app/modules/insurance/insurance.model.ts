import { model, Schema, Types } from 'mongoose';

export type TForWhom = 'SELF' | 'FAMILY';

export interface IInsurance {
  _id?: Types.ObjectId;
  normalUserId: Types.ObjectId;
  user: Types.ObjectId;
  forWhom: TForWhom;
  familyMemberName?: string;
  name: string;
  number: string;
  insuranceProvider: string;
  coverageType?: string;
  startDate?: Date;
  expiryDate: Date;
  insurance_Photo?: string;
  reminderEnabled: boolean;
  /** day offsets (30/7/1) already notified for the current expiry date */
  expiryRemindersSent: number[];
}

const insuranceSchema = new Schema<IInsurance>(
  {
    normalUserId: { type: Schema.Types.ObjectId, ref: 'NormalUser', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forWhom: { type: String, enum: ['SELF', 'FAMILY'], required: true },
    familyMemberName: { type: String, trim: true },
    name: { type: String, required: true, trim: true },
    number: { type: String, required: true, trim: true },
    insuranceProvider: { type: String, required: true, trim: true },
    coverageType: { type: String, trim: true },
    startDate: { type: Date },
    expiryDate: { type: Date, required: true },
    insurance_Photo: { type: String },
    reminderEnabled: { type: Boolean, default: true },
    expiryRemindersSent: { type: [Number], default: [] },
  },
  { timestamps: true },
);

insuranceSchema.index({ normalUserId: 1, forWhom: 1, expiryDate: 1 });
insuranceSchema.index({ reminderEnabled: 1, expiryDate: 1 });

const Insurance = model<IInsurance>('Insurance', insuranceSchema);
export default Insurance;
