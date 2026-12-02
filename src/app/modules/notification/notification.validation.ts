import { z } from 'zod';
import { CAMPAIGN_AUDIENCE } from './notification.model';

const createCampaign = z.object({
  body: z.object({
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(1000),
    audience: z.enum(CAMPAIGN_AUDIENCE),
    userIds: z.array(z.string()).max(5000).optional(),
    scheduledAt: z.string().datetime({ offset: true }).optional(),
  }),
});

const updateCampaign = z.object({
  body: z.object({
    title: z.string().trim().min(1).max(120).optional(),
    message: z.string().trim().min(1).max(1000).optional(),
    scheduledAt: z.string().datetime({ offset: true }).optional(),
  }),
});

export default { createCampaign, updateCampaign };
