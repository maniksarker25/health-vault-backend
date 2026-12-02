import { z } from 'zod';
import { BLOOD_GROUPS, GENDERS } from '../normalUser/normalUser.interface';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const phone = z.string().trim().min(6, 'Invalid phone number').max(20);
const password = z.string().min(8, 'Password must be at least 8 characters').max(128);

const emergencyContact = z.object({
  name: z.string().trim().min(1).max(100),
  phone,
  relation: z.string().trim().max(50).optional(),
});

const base = {
  fullName: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().toLowerCase().email('Invalid email format'),
  password,
  phone,
  playerId: z.string().max(200).optional(),
  language: z.enum(['en', 'el']).optional(),
  acceptPrivacyPolicy: z.literal(true, {
    errorMap: () => ({ message: 'You must accept the privacy policy (GDPR consent)' }),
  }),
};

export const normalUserRegister = z.object({
  ...base,
  role: z.literal('NORMALUSER'),
  dateOfBirth: z.coerce.date().max(new Date(), 'Date of birth cannot be in the future'),
  gender: z.enum(GENDERS),
  bloodGroup: z.enum(BLOOD_GROUPS),
  membershipId: z.string().trim().max(50).optional(),
  address: z.string().trim().max(300).optional(),
  emergencyContact: phone.optional(),
  emergencyContacts: z.array(emergencyContact).max(5).optional(),
  identificationNumber: z.string().trim().max(50).optional(),
  allergies: z.array(z.string().trim().max(100)).max(30).optional(),
  chronicConditions: z.array(z.string().trim().max(100)).max(30).optional(),
});

export const providerRegister = z.object({
  ...base,
  role: z.literal('PROVIDER'),
  providerTypeId: objectId,
  serviceId: z.array(objectId).max(50).default([]),
  displayName: z.string().trim().max(100).optional(),
  about: z.string().trim().max(2000).optional(),
  address: z.string().trim().max(300).optional(),
  location: z.string().trim().max(100).optional(),
  identificationNumber: z.string().trim().max(50).optional(),
  specialization: z.string().trim().max(100).optional(),
  medicalLicenseNumber: z.string().trim().max(100).optional(),
  yearsOfExperience: z.coerce.number().int().min(0).max(80).optional(),
  languages: z.array(z.string().trim().max(50)).max(20).optional(),
  drugLicenseNumber: z.string().trim().max(100).optional(),
  businessRegistrationNumber: z.string().trim().max(100).optional(),
  licenseExpiryDate: z.coerce.date().optional(),
});

const registerUserValidationSchema = z.object({
  body: z.discriminatedUnion('role', [normalUserRegister, providerRegister]),
});

/* ---------- profile update (fields depend on the role, checked in the service) ---------- */
export const normalUserUpdate = z
  .object({
    fullName: z.string().trim().min(1).max(100),
    phone,
    profile_image: z.string(),
    dateOfBirth: z.coerce.date().max(new Date()),
    gender: z.enum(GENDERS),
    bloodGroup: z.enum(BLOOD_GROUPS),
    address: z.string().trim().max(300),
    emergencyContact: phone,
    emergencyContacts: z.array(emergencyContact).max(5),
    identificationNumber: z.string().trim().max(50),
    allergies: z.array(z.string().trim().max(100)).max(30),
    chronicConditions: z.array(z.string().trim().max(100)).max(30),
  })
  .partial()
  .strict();

export const providerUpdate = z
  .object({
    fullName: z.string().trim().min(1).max(100),
    phone,
    profile_image: z.string(),
    displayName: z.string().trim().max(100),
    about: z.string().trim().max(2000),
    address: z.string().trim().max(300),
    location: z.string().trim().max(100),
    specialization: z.string().trim().max(100),
    yearsOfExperience: z.coerce.number().int().min(0).max(80),
    languages: z.array(z.string().trim().max(50)).max(20),
    serviceId: z.array(objectId).max(50),
  })
  .partial()
  .strict();

export const adminUpdate = z
  .object({
    fullName: z.string().trim().min(1).max(100),
    phone,
    profile_image: z.string(),
  })
  .partial()
  .strict();

const settingsValidationSchema = z.object({
  body: z
    .object({
      language: z.enum(['en', 'el']).optional(),
      notificationPreferences: z
        .object({
          appointments: z.boolean(),
          reminders: z.boolean(),
          insurance: z.boolean(),
          general: z.boolean(),
        })
        .partial()
        .optional(),
    })
    .strict(),
});

export const UserValidation = {
  registerUserValidationSchema,
  settingsValidationSchema,
};
