import { StatusCodes } from 'http-status-codes';
import mongoose, { PipelineStage, Types } from 'mongoose';
import AppError from '../../errors/AppError';
import Provider from './provider.model';
import { IProvider } from './provider.interface';
import ProviderTypes from '../providerTypes/providerTypes.model';
import Service from '../service/service.model';
import { User } from '../user/user.model';
import { USER_ROLE } from '../user/user.const';
import { toObjectId } from '../../utils/objectId';
import { getPagination, readFacet, searchRegex } from '../../utils/pagination';
import { notifyUsers } from '../notification/notification.dispatch';
import unlinkFile from '../../utils/unLinkFile';
import UserGdpr from '../user/user.gdpr';

const typeLookup: PipelineStage[] = [
  {
    $lookup: {
      from: 'providertypes',
      localField: 'providerTypeId',
      foreignField: '_id',
      as: 'providerType',
      pipeline: [{ $project: { key: 1, label: 1 } }],
    },
  },
  { $set: { providerType: { $first: '$providerType' } } },
];

const servicesLookup: PipelineStage = {
  $lookup: {
    from: 'services',
    localField: 'serviceId',
    foreignField: '_id',
    as: 'services',
    pipeline: [{ $match: { isDeleted: false } }, { $project: { title: 1, price: 1 } }],
  },
};

const userLookup = (fields: Record<string, 1>): PipelineStage[] => [
  { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'account', pipeline: [{ $project: fields }] } },
  { $set: { account: { $first: '$account' } } },
];

const PUBLIC_HIDE = {
  identification_images: 0,
  identificationNumber: 0,
  rejectionReason: 0,
  medicalLicenseNumber: 0,
  drugLicenseNumber: 0,
  businessRegistrationNumber: 0,
  __v: 0,
};

const filterMatch = (query: Record<string, unknown>) => {
  const match: Record<string, unknown> = {};
  if (typeof query.providerTypeId === 'string') match.providerTypeId = toObjectId(query.providerTypeId, 'providerTypeId');
  if (typeof query.serviceId === 'string') match.serviceId = toObjectId(query.serviceId, 'serviceId');
  const spec = searchRegex(query.specialization);
  if (spec) match.specialization = spec;
  const loc = searchRegex(query.location);
  if (loc) match.$or = [{ location: loc }, { address: loc }];
  const lang = searchRegex(query.language);
  if (lang) match.languages = lang;
  return match;
};

const SORTS: Record<string, Record<string, 1 | -1>> = {
  newest: { createdAt: -1 },
  name: { fullName: 1 },
  experience: { yearsOfExperience: -1, createdAt: -1 },
};

/* ---------------- public directory ---------------- */

const getAllProviders = async (query: Record<string, unknown>) => {
  const p = getPagination(query);
  const rx = searchRegex(query.searchTerm ?? query.search);
  const match: Record<string, unknown> = { ...filterMatch(query), approvalStatus: 'APPROVED', isActive: true };
  if (typeof query.providerType === 'string') {
    const type = await ProviderTypes.findOne({ key: query.providerType.toUpperCase() }).select('_id').lean();
    match.providerTypeId = type?._id ?? new Types.ObjectId();
  }
  const searchMatch = rx
    ? [{ $match: { $or: [{ fullName: rx }, { displayName: rx }, { specialization: rx }, { address: rx }, { location: rx }] } }]
    : [];

  const agg = await Provider.aggregate([
    { $match: match },
    ...searchMatch,
    ...userLookup({ isBlocked: 1 }),
    { $match: { 'account.isBlocked': false } },
    { $sort: SORTS[String(query.sortBy)] ?? SORTS.newest },
    {
      $facet: {
        data: [
          { $skip: p.skip },
          { $limit: p.limit },
          ...typeLookup,
          servicesLookup,
          { $project: { ...PUBLIC_HIDE, account: 0 } },
        ] as PipelineStage.FacetPipelineStage[],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  return readFacet(agg, p);
};

const availabilityLookup: PipelineStage = {
  $lookup: {
    from: 'availabilitydays',
    localField: '_id',
    foreignField: 'providerId',
    as: 'availabilityDays',
    pipeline: [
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
    ],
  },
};

const getSingleProvider = async (id: string) => {
  const [result] = await Provider.aggregate([
    { $match: { _id: toObjectId(id), approvalStatus: 'APPROVED', isActive: true } },
    ...typeLookup,
    servicesLookup,
    availabilityLookup,
    ...userLookup({ isBlocked: 1, phone: 1, email: 1 }),
    { $match: { 'account.isBlocked': false } },
    { $project: PUBLIC_HIDE },
  ]);
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Provider not found');
  return result;
};

/* ---------------- admin ---------------- */

const adminGetProviders = async (query: Record<string, unknown>) => {
  const p = getPagination(query);
  const match: Record<string, unknown> = filterMatch(query);
  if (['PENDING', 'APPROVED', 'REJECTED'].includes(String(query.approvalStatus))) match.approvalStatus = query.approvalStatus;
  if (query.isActive === 'true') match.isActive = true;
  if (query.isActive === 'false') match.isActive = false;
  const rx = searchRegex(query.searchTerm ?? query.search);

  const agg = await Provider.aggregate([
    { $match: match },
    ...userLookup({ email: 1, phone: 1, isBlocked: 1, isVerifyEmailOTPVerified: 1, createdAt: 1 }),
    ...(rx
      ? [{ $match: { $or: [{ fullName: rx }, { displayName: rx }, { specialization: rx }, { 'account.email': rx }, { 'account.phone': rx }] } }]
      : []),
    ...(query.isBlocked === 'true' ? [{ $match: { 'account.isBlocked': true } }] : []),
    ...(query.isBlocked === 'false' ? [{ $match: { 'account.isBlocked': false } }] : []),
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        data: [
          { $skip: p.skip },
          { $limit: p.limit },
          ...typeLookup,
          servicesLookup,
          {
            $lookup: {
              from: 'appointments',
              localField: '_id',
              foreignField: 'providerId',
              as: 'appointmentStats',
              pipeline: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
            },
          },
        ] as PipelineStage.FacetPipelineStage[],
        total: [{ $count: 'count' }],
        counts: [{ $group: { _id: '$approvalStatus', count: { $sum: 1 } } }],
      },
    },
  ]);
  const page = readFacet(agg, p);
  const counts = Object.fromEntries((agg[0]?.counts ?? []).map((c: { _id: string; count: number }) => [c._id, c.count]));
  return { ...page, meta: { ...page.meta, statusCounts: counts } };
};

const adminGetProvider = async (id: string) => {
  const [result] = await Provider.aggregate([
    { $match: { _id: toObjectId(id) } },
    ...typeLookup,
    servicesLookup,
    availabilityLookup,
    ...userLookup({ email: 1, phone: 1, isBlocked: 1, isVerifyEmailOTPVerified: 1, createdAt: 1, lastLoginAt: 1 }),
    {
      $lookup: {
        from: 'appointments',
        localField: '_id',
        foreignField: 'providerId',
        as: 'appointmentStats',
        pipeline: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
      },
    },
  ]);
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Provider not found');
  return result;
};

const setApproval = async (id: string, status: 'APPROVED' | 'REJECTED', reason?: string) => {
  const provider = await Provider.findByIdAndUpdate(
    toObjectId(id),
    {
      $set: {
        approvalStatus: status,
        isVerified: status === 'APPROVED',
        rejectionReason: status === 'REJECTED' ? reason : undefined,
        approvedAt: status === 'APPROVED' ? new Date() : undefined,
      },
    },
    { new: true },
  ).lean();
  if (!provider) throw new AppError(StatusCodes.NOT_FOUND, 'Provider not found');
  await notifyUsers([provider.user], {
    type: 'PROVIDER',
    template: status === 'APPROVED' ? 'PROVIDER_APPROVED' : 'PROVIDER_REJECTED',
    params: { reason },
    data: { providerId: String(provider._id), approvalStatus: status },
  });
  return provider;
};

const validateServices = async (serviceIds: string[] | undefined, providerTypeId: Types.ObjectId) => {
  if (!serviceIds?.length) return [];
  const type = await ProviderTypes.findById(providerTypeId).select('key').lean();
  const ids = serviceIds.map((s) => toObjectId(s, 'serviceId'));
  const count = await Service.countDocuments({ _id: { $in: ids }, isDeleted: false, providerType: type?.key });
  if (count !== ids.length) throw new AppError(StatusCodes.BAD_REQUEST, 'One or more services are invalid for this provider type');
  return ids;
};

/** admin adds a provider listing directly (already verified and approved) */
const adminCreateProvider = async (
  payload: Partial<IProvider> & { email: string; phone: string; password: string; providerTypeId: string; serviceId?: string[] },
  profileImage?: string,
) => {
  const providerTypeId = toObjectId(payload.providerTypeId, 'providerTypeId');
  const type = await ProviderTypes.exists({ _id: providerTypeId, isActive: true });
  if (!type) throw new AppError(StatusCodes.BAD_REQUEST, 'Invalid provider type');
  const serviceId = await validateServices(payload.serviceId, providerTypeId);

  const { email, phone, password, ...profile } = payload;
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const [user] = await User.create(
      [
        {
          fullName: payload.fullName,
          email,
          phone,
          password,
          role: USER_ROLE.PROVIDER,
          isVerifyEmailOTPVerified: true,
          privacyConsentAt: new Date(),
        },
      ],
      { session },
    );
    const [provider] = await Provider.create(
      [
        {
          ...profile,
          providerTypeId,
          serviceId,
          user: user._id,
          profile_image: profileImage,
          approvalStatus: 'APPROVED',
          isVerified: true,
          approvedAt: new Date(),
        },
      ],
      { session },
    );
    await User.updateOne({ _id: user._id }, { profileId: String(provider._id) }, { session });
    await session.commitTransaction();
    return adminGetProvider(String(provider._id));
  } catch (error) {
    await session.abortTransaction();
    unlinkFile(profileImage);
    throw error;
  } finally {
    await session.endSession();
  }
};

const adminUpdateProvider = async (
  id: string,
  payload: Partial<IProvider> & { phone?: string; providerTypeId?: string; serviceId?: string[] },
  profileImage?: string,
) => {
  const existing = await Provider.findById(toObjectId(id)).select('user providerTypeId profile_image').lean();
  if (!existing) throw new AppError(StatusCodes.NOT_FOUND, 'Provider not found');
  const { phone, providerTypeId, serviceId, ...rest } = payload;
  const set: Record<string, unknown> = { ...rest };
  const typeId = providerTypeId ? toObjectId(providerTypeId, 'providerTypeId') : existing.providerTypeId;
  if (providerTypeId) set.providerTypeId = typeId;
  if (serviceId) set.serviceId = await validateServices(serviceId, typeId);
  if (profileImage) set.profile_image = profileImage;

  const userSet: Record<string, unknown> = {};
  if (phone) userSet.phone = phone;
  if (payload.fullName) userSet.fullName = payload.fullName;
  await Promise.all([
    Provider.updateOne({ _id: existing._id }, { $set: set }, { runValidators: true }),
    Object.keys(userSet).length ? User.updateOne({ _id: existing.user }, { $set: userSet }, { runValidators: true }) : null,
  ]);
  if (profileImage && existing.profile_image) unlinkFile(existing.profile_image);
  return adminGetProvider(id);
};

const adminDeleteProvider = async (id: string) => {
  const provider = await Provider.findById(toObjectId(id)).select('user').lean();
  if (!provider) throw new AppError(StatusCodes.NOT_FOUND, 'Provider not found');
  await UserGdpr.eraseUser(String(provider.user));
  return { _id: provider._id };
};

const ProviderServices = {
  getAllProviders,
  getSingleProvider,
  adminGetProviders,
  adminGetProvider,
  setApproval,
  adminCreateProvider,
  adminUpdateProvider,
  adminDeleteProvider,
};
export default ProviderServices;
