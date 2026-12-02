import { z } from 'zod';

const n = (min: number, max: number) => z.coerce.number().min(min).max(max);
const metrics = {
  systolic: n(40, 300),
  diastolic: n(20, 200),
  heartRate: n(20, 300),
  weight: n(0.5, 500),
  bloodSugar: n(10, 1000),
  temperature: n(30, 45),
  oxygenSaturation: n(50, 100),
};

/** accepts "120/80" for convenience and splits it into systolic/diastolic */
const withBloodPressure = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => {
    if (v && typeof v === 'object' && typeof (v as Record<string, unknown>).bloodPressure === 'string') {
      const o = { ...(v as Record<string, unknown>) };
      const [s, d] = String(o.bloodPressure).split('/').map((x) => Number(x.trim()));
      if (s) o.systolic = s;
      if (d) o.diastolic = d;
      delete o.bloodPressure;
      return o;
    }
    return v;
  }, schema);

const createHealthLog = z.object({
  body: withBloodPressure(
    z
      .object({
        forWhom: z.enum(['SELF', 'FAMILY']).default('SELF'),
        familyMemberName: z.string().trim().max(100).optional(),
        recordedAt: z.coerce.date().max(new Date(Date.now() + 5 * 60 * 1000), 'recordedAt cannot be in the future').optional(),
        note: z.string().trim().max(500).optional(),
        ...Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, v.optional()])),
      })
      .refine((v) => Object.keys(metrics).some((k) => (v as Record<string, unknown>)[k] !== undefined), {
        message: 'Provide at least one measurement',
      })
      .refine((v) => v.forWhom === 'SELF' || !!v.familyMemberName, {
        path: ['familyMemberName'],
        message: 'familyMemberName is required for FAMILY logs',
      }),
  ),
});

const updateHealthLog = z.object({
  body: withBloodPressure(
    z
      .object({
        familyMemberName: z.string().trim().max(100),
        recordedAt: z.coerce.date(),
        note: z.string().trim().max(500),
        ...metrics,
      })
      .partial(),
  ),
});

export default { createHealthLog, updateHealthLog };
