import { model, Schema, Types } from 'mongoose';

export const APPOINTMENT_STATUS = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const;
export type TAppointmentStatus = (typeof APPOINTMENT_STATUS)[number];
export const ACTIVE_STATUSES: TAppointmentStatus[] = ['PENDING', 'CONFIRMED'];

export interface IAppointment {
  _id?: Types.ObjectId;
  normalUserId: Types.ObjectId;
  providerId: Types.ObjectId;
  serviceId: Types.ObjectId;
  reasonForVisit: string;
  appointmentDateTime: Date;
  durationMinutes: number;
  status: TAppointmentStatus;
  /** true while PENDING/CONFIRMED – used by the unique "no double booking" index */
  isActive: boolean;
  cancelledBy?: 'PATIENT' | 'PROVIDER' | 'ADMIN';
  cancellationReason?: string;
  reminderSentAt?: Date;
  createdAt?: Date;
}

const appointmentSchema = new Schema<IAppointment>(
  {
    normalUserId: { type: Schema.Types.ObjectId, ref: 'NormalUser', required: true },
    providerId: { type: Schema.Types.ObjectId, ref: 'Provider', required: true },
    serviceId: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    reasonForVisit: { type: String, required: true, trim: true },
    appointmentDateTime: { type: Date, required: true },
    durationMinutes: { type: Number, default: 30 },
    status: { type: String, enum: APPOINTMENT_STATUS, default: 'PENDING' },
    isActive: { type: Boolean, default: true },
    cancelledBy: { type: String, enum: ['PATIENT', 'PROVIDER', 'ADMIN'] },
    cancellationReason: { type: String, trim: true },
    reminderSentAt: { type: Date },
  },
  { timestamps: true },
);

appointmentSchema.pre('save', function (next) {
  this.isActive = ACTIVE_STATUSES.includes(this.status);
  next();
});

// a provider can't have two active appointments at the same time
appointmentSchema.index(
  { providerId: 1, appointmentDateTime: 1 },
  { unique: true, partialFilterExpression: { isActive: true }, name: 'no_double_booking' },
);
appointmentSchema.index({ normalUserId: 1, appointmentDateTime: -1 });
appointmentSchema.index({ providerId: 1, status: 1, appointmentDateTime: -1 });
appointmentSchema.index({ status: 1, appointmentDateTime: -1 });
appointmentSchema.index({ isActive: 1, reminderSentAt: 1, appointmentDateTime: 1 });

const Appointment = model<IAppointment>('Appointment', appointmentSchema);
export default Appointment;
