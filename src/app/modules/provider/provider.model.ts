import { model, Schema } from 'mongoose';
import { APPROVAL_STATUS, IProvider } from './provider.interface';

const providerSchema = new Schema<IProvider>(
  {
    user: { type: Schema.Types.ObjectId, required: true, ref: 'User', unique: true },
    profile_image: { type: String },
    fullName: { type: String, required: true, trim: true },
    displayName: { type: String, trim: true },
    providerTypeId: { type: Schema.Types.ObjectId, required: true, ref: 'ProviderTypes' },
    serviceId: [{ type: Schema.Types.ObjectId, ref: 'Service' }],
    about: { type: String },
    address: { type: String, trim: true },
    location: { type: String, trim: true },
    identificationNumber: { type: String, trim: true },
    identification_images: { type: String },
    specialization: { type: String, trim: true },
    medicalLicenseNumber: { type: String, trim: true },
    yearsOfExperience: { type: Number, min: 0 },
    languages: [{ type: String, trim: true }],
    drugLicenseNumber: { type: String, trim: true },
    businessRegistrationNumber: { type: String, trim: true },
    licenseExpiryDate: { type: Date },
    approvalStatus: { type: String, enum: APPROVAL_STATUS, default: 'PENDING' },
    rejectionReason: { type: String },
    approvedAt: { type: Date },
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

providerSchema.index({ approvalStatus: 1, isActive: 1, providerTypeId: 1, createdAt: -1 });
providerSchema.index({ createdAt: -1 });

const Provider = model<IProvider>('Provider', providerSchema);
export default Provider;
