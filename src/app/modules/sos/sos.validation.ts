import { z } from 'zod';

const coords = {
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
};

const trigger = z.object({
  body: z
    .object({
      ...coords,
      latitude: coords.latitude.optional(),
      longitude: coords.longitude.optional(),
      accuracy: z.coerce.number().min(0).optional(),
      address: z.string().trim().max(300).optional(),
      message: z.string().trim().max(500).optional(),
    })
    .refine((v) => (v.latitude === undefined) === (v.longitude === undefined), {
      message: 'latitude and longitude must be sent together',
    }),
});

const updateLocation = z.object({
  body: z.object({ ...coords, accuracy: z.coerce.number().min(0).optional(), address: z.string().trim().max(300).optional() }),
});

const resolve = z.object({
  body: z.object({ resolutionNote: z.string().trim().max(500).optional() }).default({}),
});

export default { trigger, updateLocation, resolve };
