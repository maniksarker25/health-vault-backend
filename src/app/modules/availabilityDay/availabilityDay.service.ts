import { StatusCodes } from 'http-status-codes';
import AppError from '../../errors/AppError';
import AvailabilityDay from './availabilityDay.model';
import AvailabilitySlot from '../availabilitySlot/availabilitySlot.model';
import { toObjectId } from '../../utils/objectId';

const DAY_ORDER = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** provider availability: days with their slots in one aggregation */
const getAvailability = async (providerId: string) => {
  const days = await AvailabilityDay.aggregate([
    { $match: { providerId: toObjectId(providerId) } },
    {
      $lookup: {
        from: 'availabilityslots',
        localField: '_id',
        foreignField: 'availabilityDayId',
        as: 'availabilitySlots',
        pipeline: [{ $sort: { startTime: 1 } }, { $project: { startTime: 1, endTime: 1 } }],
      },
    },
    { $project: { dayOfWeek: 1, availabilitySlots: 1 } },
  ]);
  return days.sort((a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek));
};

const createAvailabilityDay = async (profileId: string, dayOfWeek: string) => {
  try {
    return await AvailabilityDay.create({ providerId: toObjectId(profileId), dayOfWeek });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw new AppError(StatusCodes.CONFLICT, 'This day is already in your availability');
    }
    throw error;
  }
};

const deleteAvailabilityDay = async (profileId: string, dayId: string) => {
  const day = await AvailabilityDay.findOneAndDelete({ _id: toObjectId(dayId), providerId: toObjectId(profileId) }).lean();
  if (!day) throw new AppError(StatusCodes.NOT_FOUND, 'Availability day not found');
  await AvailabilitySlot.deleteMany({ availabilityDayId: day._id });
  return { _id: day._id };
};

const createSlot = async (profileId: string, payload: { availabilityDayId: string; startTime: string; endTime: string }) => {
  if (!HHMM.test(payload.startTime) || !HHMM.test(payload.endTime)) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'Times must be in HH:mm format');
  }
  if (payload.endTime <= payload.startTime) throw new AppError(StatusCodes.BAD_REQUEST, 'endTime must be after startTime');
  const day = await AvailabilityDay.exists({ _id: toObjectId(payload.availabilityDayId), providerId: toObjectId(profileId) });
  if (!day) throw new AppError(StatusCodes.FORBIDDEN, 'Availability day not found');
  const overlap = await AvailabilitySlot.exists({
    availabilityDayId: day._id,
    startTime: { $lt: payload.endTime },
    endTime: { $gt: payload.startTime },
  });
  if (overlap) throw new AppError(StatusCodes.CONFLICT, 'This slot overlaps an existing slot');
  return AvailabilitySlot.create({ availabilityDayId: day._id, startTime: payload.startTime, endTime: payload.endTime });
};

const deleteSlot = async (profileId: string, slotId: string) => {
  const slot = await AvailabilitySlot.findById(toObjectId(slotId)).select('availabilityDayId').lean();
  const owned = slot && (await AvailabilityDay.exists({ _id: slot.availabilityDayId, providerId: toObjectId(profileId) }));
  if (!slot || !owned) throw new AppError(StatusCodes.NOT_FOUND, 'Availability slot not found');
  await AvailabilitySlot.deleteOne({ _id: slot._id });
  return { _id: slot._id };
};

export default { getAvailability, createAvailabilityDay, deleteAvailabilityDay, createSlot, deleteSlot };
