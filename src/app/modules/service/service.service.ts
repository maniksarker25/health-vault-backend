import { StatusCodes } from 'http-status-codes';
import Service from './service.model';
import ProviderTypes from '../providerTypes/providerTypes.model';
import Provider from '../provider/provider.model';
import AppError from '../../errors/AppError';
import { USER_ROLE } from '../user/user.const';
import { toObjectId } from '../../utils/objectId';
import { getPagination, buildMeta, searchRegex } from '../../utils/pagination';

type TActor = { role: string; profileId?: string };

const createService = async (actor: TActor, payload: { title: string; price: number; providerType?: string }) => {
  if (actor.role === USER_ROLE.ADMIN) {
    if (!payload.providerType) throw new AppError(StatusCodes.BAD_REQUEST, 'providerType is required');
    const type = await ProviderTypes.exists({ key: payload.providerType, isActive: true });
    if (!type) throw new AppError(StatusCodes.BAD_REQUEST, 'Invalid or inactive provider type');
    return Service.create({ title: payload.title, price: payload.price, providerType: payload.providerType, isAdminCreated: true });
  }
  // provider: the type comes from the provider profile
  const provider = await Provider.findById(toObjectId(actor.profileId)).select('providerTypeId').lean();
  if (!provider) throw new AppError(StatusCodes.NOT_FOUND, 'Provider profile not found');
  const type = await ProviderTypes.findById(provider.providerTypeId).select('key').lean();
  const service = await Service.create({
    title: payload.title,
    price: payload.price,
    providerType: type?.key ?? 'OTHER',
    providerId: provider._id,
    isAdminCreated: false,
  });
  // own services are offered automatically
  await Provider.updateOne({ _id: provider._id }, { $addToSet: { serviceId: service._id } });
  return service;
};

/** catalogue services created by the admin for a provider type */
const getAdminServices = (providerType: string) =>
  Service.find({ isAdminCreated: true, isDeleted: false, providerType: providerType.toUpperCase() }).sort({ title: 1 }).lean();

const getMyCreatedServices = (profileId: string) =>
  Service.find({ providerId: toObjectId(profileId), isDeleted: false }).sort({ createdAt: -1 }).lean();

const getServiceByProviderType = async (providerType: string, query: Record<string, unknown>) => {
  const p = getPagination(query, 50);
  const filter = { providerType: providerType.toUpperCase(), isAdminCreated: true, isDeleted: false };
  const [data, total] = await Promise.all([
    Service.find(filter).sort({ title: 1 }).skip(p.skip).limit(p.limit).lean(),
    Service.countDocuments(filter),
  ]);
  return { meta: buildMeta(p, total), data };
};

/** admin: every service (catalogue + provider created) */
const adminListServices = async (query: Record<string, unknown>) => {
  const p = getPagination(query, 20);
  const filter: Record<string, unknown> = { isDeleted: query.isDeleted === 'true' };
  if (typeof query.providerType === 'string') filter.providerType = query.providerType.toUpperCase();
  if (query.isAdminCreated === 'true') filter.isAdminCreated = true;
  if (query.isAdminCreated === 'false') filter.isAdminCreated = false;
  const rx = searchRegex(query.searchTerm ?? query.search);
  if (rx) filter.title = rx;
  const [data, total] = await Promise.all([
    Service.find(filter)
      .populate({ path: 'providerId', select: 'fullName displayName' })
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .lean(),
    Service.countDocuments(filter),
  ]);
  return { meta: buildMeta(p, total), data };
};

const ownership = (actor: TActor, id: string) =>
  actor.role === USER_ROLE.ADMIN
    ? { _id: toObjectId(id), isDeleted: false }
    : { _id: toObjectId(id), providerId: toObjectId(actor.profileId), isDeleted: false };

const updatedService = async (actor: TActor, id: string, payload: { title?: string; price?: number }) => {
  const result = await Service.findOneAndUpdate(ownership(actor, id), { $set: payload }, { new: true, runValidators: true }).lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Service not found');
  return result;
};

const deleteService = async (actor: TActor, id: string) => {
  const result = await Service.findOneAndUpdate(ownership(actor, id), { $set: { isDeleted: true } }, { new: true }).lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Service not found');
  await Provider.updateMany({ serviceId: result._id }, { $pull: { serviceId: result._id } });
  return result;
};

export default {
  createService,
  getAdminServices,
  getMyCreatedServices,
  getServiceByProviderType,
  adminListServices,
  updatedService,
  deleteService,
};
