import express from 'express';
import { z } from 'zod';
import { StatusCodes } from 'http-status-codes';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { USER_ROLE } from '../user/user.const';
import S from './availabilityDay.service';

const router = express.Router();
const provider = auth(USER_ROLE.PROVIDER);
const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });
const dayBody = z.object({ body: z.object({ dayOfWeek: z.enum(['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI']) }) });

router.post(
  '/create-availability-day',
  provider,
  validateRequest(dayBody),
  catchAsync(async (req, res) => {
    const data = await S.createAvailabilityDay(String(req.user.profileId), req.body.dayOfWeek);
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Availability day created', data });
  }),
);
router.get(
  '/my-availability-days',
  provider,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Availability retrieved'), data: await S.getAvailability(String(req.user.profileId)) });
  }),
);
router.delete(
  '/:id',
  provider,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Availability day deleted'), data: await S.deleteAvailabilityDay(String(req.user.profileId), req.params.id) });
  }),
);
// public: used by the booking screen
router.get(
  '/provider-availability/:providerId',
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Availability retrieved'), data: await S.getAvailability(req.params.providerId) });
  }),
);

export const availabilityDayRoutes = router;
