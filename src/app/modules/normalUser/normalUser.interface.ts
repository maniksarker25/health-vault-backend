import { Types } from 'mongoose';

export const GENDERS = ['MALE', 'FEMALE', 'OTHER'] as const;
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export type TEmergencyContact = { name: string; phone: string; relation?: string };

export interface INormalUser {
  _id?: Types.ObjectId;
  user: Types.ObjectId;
  profile_image?: string;
  fullName: string;
  dateOfBirth: Date;
  gender: (typeof GENDERS)[number];
  bloodGroup: (typeof BLOOD_GROUPS)[number];
  membershipId: string;
  address?: string;
  emergencyContact?: string;
  emergencyContacts: TEmergencyContact[];
  identificationNumber?: string;
  allergies: string[];
  chronicConditions: string[];
}
