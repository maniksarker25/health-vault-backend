import { model, Schema, Types } from 'mongoose';

export const SOS_STATUS = ['ACTIVE', 'RESOLVED', 'CANCELLED'] as const;

export interface ISosAlert {
  _id?: Types.ObjectId;
  normalUserId: Types.ObjectId;
  user: Types.ObjectId;
  status: (typeof SOS_STATUS)[number];
  location?: { type: 'Point'; coordinates: [number, number] }; // [lng, lat]
  address?: string;
  accuracy?: number;
  message?: string;
  locationHistory: { lat: number; lng: number; at: Date }[];
  resolvedAt?: Date;
  resolvedBy?: Types.ObjectId;
  resolutionNote?: string;
  createdAt?: Date;
}

const sosSchema = new Schema<ISosAlert>(
  {
    normalUserId: { type: Schema.Types.ObjectId, ref: 'NormalUser', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: SOS_STATUS, default: 'ACTIVE' },
    location: {
      type: { type: String, enum: ['Point'] },
      coordinates: { type: [Number] },
    },
    address: { type: String, trim: true },
    accuracy: { type: Number },
    message: { type: String, trim: true },
    locationHistory: {
      type: [{ _id: false, lat: Number, lng: Number, at: Date }],
      default: [],
    },
    resolvedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolutionNote: { type: String },
  },
  { timestamps: true },
);
sosSchema.index({ status: 1, createdAt: -1 });
sosSchema.index({ normalUserId: 1, createdAt: -1 });

const SosAlert = model<ISosAlert>('SosAlert', sosSchema);
export default SosAlert;

/** Greek emergency numbers shown in the app */
export const EMERGENCY_NUMBERS = [
  { name: 'European emergency number', number: '112' },
  { name: 'Ambulance (EKAB)', number: '166' },
  { name: 'Police', number: '100' },
  { name: 'Fire service', number: '199' },
  { name: 'Coast guard', number: '108' },
  { name: 'Poison center', number: '2107793777' },
];
