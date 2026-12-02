import express from 'express';
import { z } from 'zod';
import { StatusCodes } from 'http-status-codes';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { USER_ROLE } from '../user/user.const';
import S from '../availabilityDay/availabilityDay.service';

const router = express.Router();
const provider = auth(USER_ROLE.PROVIDER);
const slotBody = z.object({
  body: z.object({ availabilityDayId: z.string(), startTime: z.string(), endTime: z.string() }),
});

router.post(
  '/create-availability-slot',
  provider,
  validateRequest(slotBody),
  catchAsync(async (req, res) => {
    const data = await S.createSlot(String(req.user.profileId), req.body);
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Availability slot created', data });
  }),
);
const remove = catchAsync(async (req, res) => {
  const slotId = req.params.id ?? req.body?.availabilitySlotId;
  const data = await S.deleteSlot(String(req.user.profileId), slotId);
  sendResponse(res, { statusCode: StatusCodes.OK, success: true, message: 'Availability slot deleted', data });
});
router.delete('/delete-availability-slot/:id', provider, remove);
router.delete('/delete-availability-slot', provider, remove); // legacy: id in body

export const availabilitySlotRoutes = router;
