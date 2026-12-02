import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const profile = {
  fullName: z.string().trim().min(1).max(100),
  displayName: z.string().trim().max(100),
  about: z.string().trim().max(2000),
  address: z.string().trim().max(300),
  location: z.string().trim().max(100),
  identificationNumber: z.string().trim().max(50),
  specialization: z.string().trim().max(100),
  medicalLicenseNumber: z.string().trim().max(100),
  yearsOfExperience: z.coerce.number().int().min(0).max(80),
  languages: z.array(z.string().trim().max(50)).max(20),
  drugLicenseNumber: z.string().trim().max(100),
  businessRegistrationNumber: z.string().trim().max(100),
  licenseExpiryDate: z.coerce.date(),
  serviceId: z.array(objectId).max(50),
  isActive: z.boolean(),
};

const adminCreate = z.object({
  body: z
    .object(profile)
    .partial()
    .extend({
      fullName: profile.fullName,
      email: z.string().trim().toLowerCase().email(),
      phone: z.string().trim().min(6).max(20),
      password: z.string().min(8).max(128),
      providerTypeId: objectId,
    }),
});

const adminUpdate = z.object({
  body: z
    .object({ ...profile, phone: z.string().trim().min(6).max(20), providerTypeId: objectId })
    .partial()
    .strict(),
});

const approval = z.object({
  body: z
    .object({
      status: z.enum(['APPROVED', 'REJECTED']),
      reason: z.string().trim().max(500).optional(),
    })
    .refine((v) => v.status === 'APPROVED' || !!v.reason, { path: ['reason'], message: 'A reason is required when rejecting' }),
});

export default { adminCreate, adminUpdate, approval };
