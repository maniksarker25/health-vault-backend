import { Schema, model, Types } from 'mongoose';

export const HEALTH_METRICS = ['systolic', 'diastolic', 'heartRate', 'weight', 'bloodSugar', 'temperature', 'oxygenSaturation'] as const;
export type THealthMetric = (typeof HEALTH_METRICS)[number];

export interface IHealthLog {
  _id?: Types.ObjectId;
  normalUserId: Types.ObjectId;
  forWhom: 'SELF' | 'FAMILY';
  familyMemberName?: string;
  recordedAt: Date;
  systolic?: number; // mmHg
  diastolic?: number; // mmHg
  heartRate?: number; // bpm
  weight?: number; // kg
  bloodSugar?: number; // mg/dL
  temperature?: number; // °C
  oxygenSaturation?: number; // %
  note?: string;
}

const healthLogSchema = new Schema<IHealthLog>(
  {
    normalUserId: { type: Schema.Types.ObjectId, ref: 'NormalUser', required: true },
    forWhom: { type: String, enum: ['SELF', 'FAMILY'], required: true },
    familyMemberName: { type: String, trim: true },
    recordedAt: { type: Date, default: Date.now },
    systolic: { type: Number, min: 40, max: 300 },
    diastolic: { type: Number, min: 20, max: 200 },
    heartRate: { type: Number, min: 20, max: 300 },
    weight: { type: Number, min: 0.5, max: 500 },
    bloodSugar: { type: Number, min: 10, max: 1000 },
    temperature: { type: Number, min: 30, max: 45 },
    oxygenSaturation: { type: Number, min: 50, max: 100 },
    note: { type: String, trim: true },
  },
  { timestamps: true },
);

healthLogSchema.index({ normalUserId: 1, forWhom: 1, recordedAt: -1 });

const HealthLog = model<IHealthLog>('HealthLog', healthLogSchema);
export default HealthLog;
