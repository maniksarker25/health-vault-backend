import { StatusCodes } from 'http-status-codes';
import Insurance, { IInsurance } from './insurance.model';
import AppError from '../../errors/AppError';
import unlinkFile from '../../utils/unLinkFile';
import { toObjectId } from '../../utils/objectId';

type TOwner = { userId: string; profileId: string };

const createInsurance = async (owner: TOwner, payload: Partial<IInsurance>, photo?: string) =>
  Insurance.create({
    ...payload,
    insurance_Photo: photo,
    normalUserId: toObjectId(owner.profileId),
    user: toObjectId(owner.userId),
  });

const updateInsurance = async (profileId: string, id: string, payload: Partial<IInsurance>, photo?: string) => {
  const existing = await Insurance.findOne({ _id: toObjectId(id), normalUserId: toObjectId(profileId) });
  if (!existing) throw new AppError(StatusCodes.NOT_FOUND, 'Insurance not found');
  const oldPhoto = existing.insurance_Photo;
  // a new expiry date restarts the 30/7/1 day reminders
  if (payload.expiryDate && new Date(payload.expiryDate).getTime() !== existing.expiryDate.getTime()) {
    existing.expiryRemindersSent = [];
  }
  Object.assign(existing, payload);
  if (photo) existing.insurance_Photo = photo;
  await existing.save();
  if (photo && oldPhoto) unlinkFile(oldPhoto);
  return existing;
};

const deleteInsurance = async (profileId: string, id: string) => {
  const doc = await Insurance.findOneAndDelete({ _id: toObjectId(id), normalUserId: toObjectId(profileId) }).lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'Insurance not found');
  unlinkFile(doc.insurance_Photo);
  return { _id: doc._id };
};

const getMyInsurances = async (profileId: string, forWhom?: string) => {
  const filter: Record<string, unknown> = { normalUserId: toObjectId(profileId) };
  if (forWhom === 'SELF' || forWhom === 'FAMILY') filter.forWhom = forWhom;
  else if (forWhom && forWhom !== 'ALL') throw new AppError(StatusCodes.BAD_REQUEST, 'forWhom must be SELF, FAMILY or ALL');
  const now = Date.now();
  const list = await Insurance.find(filter).select('-expiryRemindersSent').sort({ expiryDate: 1 }).lean();
  return list.map((i) => ({
    ...i,
    isExpired: i.expiryDate.getTime() < now,
    daysToExpiry: Math.ceil((i.expiryDate.getTime() - now) / (24 * 3600 * 1000)),
  }));
};

export default { createInsurance, updateInsurance, deleteInsurance, getMyInsurances };
