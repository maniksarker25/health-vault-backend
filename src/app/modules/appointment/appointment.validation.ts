import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const createAppointmentData = z.object({
  body: z.object({
    providerId: objectId,
    serviceId: objectId,
    reasonForVisit: z.string().trim().min(1).max(1000),
    appointmentDateTime: z.coerce.date(),
  }),
});

const updateStatusAppointment = z.object({
  body: z.object({
    status: z.enum(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED']),
    cancellationReason: z.string().trim().max(500).optional(),
  }),
});

const providerStatus = z.object({
  body: z.object({
    status: z.enum(['CONFIRMED', 'COMPLETED', 'CANCELLED']),
    cancellationReason: z.string().trim().max(500).optional(),
  }),
});

const cancel = z.object({
  body: z.object({ cancellationReason: z.string().trim().max(500).optional() }).default({}),
});

export default { createAppointmentData, updateStatusAppointment, providerStatus, cancel };
