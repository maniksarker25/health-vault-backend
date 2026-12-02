import { Types } from 'mongoose';

export const APPROVAL_STATUS = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type TApprovalStatus = (typeof APPROVAL_STATUS)[number];

export interface IProvider {
  _id?: Types.ObjectId;
  user: Types.ObjectId;
  providerTypeId: Types.ObjectId;
  serviceId: Types.ObjectId[];
  profile_image?: string;
  displayName?: string;
  fullName: string;
  about?: string;
  address?: string;
  location?: string; // city / area used for filtering
  identificationNumber?: string;
  identification_images?: string;
  // Doctor-specific
  specialization?: string;
  medicalLicenseNumber?: string;
  yearsOfExperience?: number;
  languages?: string[];
  // Pharmacy/Business-specific
  drugLicenseNumber?: string;
  businessRegistrationNumber?: string;
  licenseExpiryDate?: Date;
  approvalStatus: TApprovalStatus;
  rejectionReason?: string;
  approvedAt?: Date;
  /** true only when approvalStatus === APPROVED (kept for older clients) */
  isVerified: boolean;
  isActive: boolean;
}
