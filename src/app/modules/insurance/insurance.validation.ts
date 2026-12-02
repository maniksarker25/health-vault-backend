import { z } from 'zod';

const fields = {
  forWhom: z.enum(['SELF', 'FAMILY']),
  familyMemberName: z.string().trim().max(100),
  name: z.string().trim().min(1).max(150),
  number: z.string().trim().min(1).max(100),
  insuranceProvider: z.string().trim().min(1).max(150),
  coverageType: z.string().trim().max(100),
  startDate: z.coerce.date(),
  expiryDate: z.coerce.date(),
  reminderEnabled: z.boolean(),
};

const createInsurance = z.object({
  body: z
    .object({
      ...fields,
      familyMemberName: fields.familyMemberName.optional(),
      coverageType: fields.coverageType.optional(),
      startDate: fields.startDate.optional(),
      reminderEnabled: fields.reminderEnabled.default(true),
    })
    .refine((v) => v.forWhom === 'SELF' || !!v.familyMemberName, {
      path: ['familyMemberName'],
      message: 'familyMemberName is required for FAMILY insurance',
    }),
});

const updateInsurance = z.object({ body: z.object(fields).partial() });

export default { createInsurance, updateInsurance };
