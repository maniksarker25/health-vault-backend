import { z } from 'zod';

const createServiceData = z.object({
  body: z.object({
    title: z.string().trim().min(1, 'Service title is required').max(150),
    price: z.coerce.number().min(0, 'Price must be positive'),
    // required for admin (the provider type this catalogue service belongs to)
    providerType: z.string().trim().toUpperCase().optional(),
  }),
});

const updateServiceData = z.object({
  body: z
    .object({
      title: z.string().trim().min(1).max(150),
      price: z.coerce.number().min(0),
    })
    .partial()
    .strict(),
});

export default { createServiceData, updateServiceData };
