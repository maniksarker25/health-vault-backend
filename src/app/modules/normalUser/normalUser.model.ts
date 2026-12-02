import { model, Schema } from 'mongoose';
import { BLOOD_GROUPS, GENDERS, INormalUser } from './normalUser.interface';

const normalUserSchema = new Schema<INormalUser>(
  {
    user: { type: Schema.Types.ObjectId, required: true, ref: 'User', unique: true },
    profile_image: { type: String },
    fullName: { type: String, required: true, trim: true },
    dateOfBirth: { type: Date, required: true },
    gender: { type: String, enum: GENDERS, required: true },
    bloodGroup: { type: String, enum: BLOOD_GROUPS, required: true },
    membershipId: { type: String, required: true, unique: true, trim: true },
    address: { type: String, trim: true },
    // primary emergency phone (kept for backwards compatibility)
    emergencyContact: { type: String, trim: true },
    emergencyContacts: {
      type: [
        {
          _id: false,
          name: { type: String, required: true, trim: true },
          phone: { type: String, required: true, trim: true },
          relation: { type: String, trim: true },
        },
      ],
      default: [],
    },
    identificationNumber: { type: String, trim: true },
    allergies: { type: [String], default: [] },
    chronicConditions: { type: [String], default: [] },
  },
  { timestamps: true },
);

normalUserSchema.index({ createdAt: -1 });
normalUserSchema.index({ fullName: 'text', membershipId: 'text' });

const NormalUser = model<INormalUser>('NormalUser', normalUserSchema);
export default NormalUser;
