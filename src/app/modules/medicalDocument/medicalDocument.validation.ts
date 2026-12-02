import { z } from 'zod';
import { DOCUMENT_CATEGORIES } from './medicalDocument.model';

const tags = z
  .array(z.string().trim().toLowerCase().min(1).max(30))
  .max(15)
  .transform((t) => Array.from(new Set(t)));

const meta = {
  title: z.string().trim().min(1).max(150),
  category: z.enum(DOCUMENT_CATEGORIES),
  tags,
  forWhom: z.enum(['SELF', 'FAMILY']),
  familyMemberName: z.string().trim().max(100),
  documentDate: z.coerce.date(),
};

const upload = z.object({
  body: z
    .object({ ...meta, title: meta.title.optional() })
    .partial()
    .default({}),
});

const update = z.object({ body: z.object(meta).partial().strict() });

const share = z.object({
  body: z.object({ expiresInHours: z.coerce.number().int().min(1).max(24 * 30).default(72) }).default({}),
});

const moderate = z.object({
  body: z.object({
    status: z.enum(['APPROVED', 'REJECTED']),
    moderationNote: z.string().trim().max(500).optional(),
  }),
});

export default { upload, update, share, moderate };
