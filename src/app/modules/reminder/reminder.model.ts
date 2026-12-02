import { model, Schema, Types } from 'mongoose';

export const REMINDER_SCHEDULES = ['Daily', 'Weekly', 'Monthly'] as const;
export const INTAKE_STATUS = ['PENDING', 'TAKEN', 'MISSED', 'SKIPPED'] as const;

export interface IReminder {
  _id?: Types.ObjectId;
  normalUserId: Types.ObjectId;
  user: Types.ObjectId;
  pillName: string;
  dosage: string;
  schedule: (typeof REMINDER_SCHEDULES)[number];
  times: string[]; // "HH:mm" in APP_TIMEZONE
  timesPerDay: number;
  startDate: Date; // date only (UTC midnight)
  endDate: Date;
  instructions?: string;
  assignedTo: string; // "SELF" or family member name
  isActive: boolean;
  lastNotifiedAt?: Date;
  scheduleMeta?: { dayOfWeek?: number; dayOfMonth?: number };
  prescription_file?: string;
}

const reminderSchema = new Schema<IReminder>(
  {
    normalUserId: { type: Schema.Types.ObjectId, ref: 'NormalUser', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    pillName: { type: String, required: true, trim: true },
    dosage: { type: String, required: true, trim: true },
    schedule: { type: String, enum: REMINDER_SCHEDULES, required: true },
    times: { type: [String], required: true },
    timesPerDay: { type: Number, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    instructions: { type: String, trim: true },
    assignedTo: { type: String, default: 'SELF', trim: true },
    isActive: { type: Boolean, default: true },
    lastNotifiedAt: { type: Date },
    scheduleMeta: {
      dayOfWeek: { type: Number, min: 0, max: 6 },
      dayOfMonth: { type: Number, min: 1, max: 31 },
    },
    prescription_file: { type: String },
  },
  { timestamps: true },
);

reminderSchema.index({ normalUserId: 1, createdAt: -1 });
// used by the scheduler every minute
reminderSchema.index({ isActive: 1, times: 1, startDate: 1, endDate: 1 });

const Reminder = model<IReminder>('Reminder', reminderSchema);
export default Reminder;

/* ---------------- adherence history ---------------- */
export interface IMedicationIntake {
  reminderId: Types.ObjectId;
  normalUserId: Types.ObjectId;
  scheduledAt: Date;
  status: (typeof INTAKE_STATUS)[number];
  takenAt?: Date;
  note?: string;
}

const intakeSchema = new Schema<IMedicationIntake>(
  {
    reminderId: { type: Schema.Types.ObjectId, ref: 'Reminder', required: true },
    normalUserId: { type: Schema.Types.ObjectId, ref: 'NormalUser', required: true },
    scheduledAt: { type: Date, required: true },
    status: { type: String, enum: INTAKE_STATUS, default: 'PENDING' },
    takenAt: { type: Date },
    note: { type: String, trim: true },
  },
  { timestamps: true },
);
intakeSchema.index({ reminderId: 1, scheduledAt: 1 }, { unique: true });
intakeSchema.index({ normalUserId: 1, scheduledAt: -1 });
intakeSchema.index({ status: 1, scheduledAt: 1 });

export const MedicationIntake = model<IMedicationIntake>('MedicationIntake', intakeSchema);
