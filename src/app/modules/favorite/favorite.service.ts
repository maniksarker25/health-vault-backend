import { StatusCodes } from 'http-status-codes';
import AppError from '../../errors/AppError';
import Favorite from './favorite.model';
import Provider from '../provider/provider.model';
import { toObjectId } from '../../utils/objectId';

const addFavorite = async (providerId: string, profileId: string) => {
  const pid = toObjectId(providerId, 'providerId');
  const exists = await Provider.exists({ _id: pid, approvalStatus: 'APPROVED' });
  if (!exists) throw new AppError(StatusCodes.NOT_FOUND, 'Provider not found');
  try {
    return await Favorite.create({ normalUserId: toObjectId(profileId), providerId: pid });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new AppError(StatusCodes.CONFLICT, 'Already in favorites');
    throw error;
  }
};

/** favorites with provider + type in one aggregation */
const myFavorites = (profileId: string) =>
  Favorite.aggregate([
    { $match: { normalUserId: toObjectId(profileId) } },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: 'providers',
        localField: 'providerId',
        foreignField: '_id',
        as: 'provider',
        pipeline: [
          { $lookup: { from: 'providertypes', localField: 'providerTypeId', foreignField: '_id', as: 'providerType', pipeline: [{ $project: { key: 1, label: 1 } }] } },
          {
            $project: {
              fullName: 1,
              displayName: 1,
              profile_image: 1,
              specialization: 1,
              address: 1,
              location: 1,
              approvalStatus: 1,
              isActive: 1,
              providerType: { $first: '$providerType' },
            },
          },
        ],
      },
    },
    { $set: { provider: { $first: '$provider' } } },
    { $match: { provider: { $ne: null } } },
  ]);

const removeFavorite = async (providerId: string, profileId: string) => {
  const deleted = await Favorite.findOneAndDelete({
    normalUserId: toObjectId(profileId),
    providerId: toObjectId(providerId, 'providerId'),
  }).lean();
  if (!deleted) throw new AppError(StatusCodes.NOT_FOUND, 'Favorite not found');
  return deleted;
};

export default { addFavorite, removeFavorite, myFavorites };
