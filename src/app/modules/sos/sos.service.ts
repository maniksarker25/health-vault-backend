import { StatusCodes } from 'http-status-codes';
import AppError from '../../errors/AppError';
import SosAlert, { EMERGENCY_NUMBERS } from './sos.model';
import NormalUser from '../normalUser/normalUser.model';
import { toObjectId } from '../../utils/objectId';
import { getPagination, facetPage, readFacet, searchRegex } from '../../utils/pagination';
import { notifyAdmins } from '../notification/notification.dispatch';
import { getIO, roleRoom } from '../../socket/socket';
import { USER_ROLE } from '../user/user.const';

type TOwner = { userId: string; profileId: string };
type TLocation = { latitude?: number; longitude?: number; accuracy?: number; address?: string };

const mapsLink = (lat?: number, lng?: number) =>
  lat !== undefined && lng !== undefined ? `https://maps.google.com/?q=${lat},${lng}` : undefined;

const emergencyInfo = async (profileId: string) => {
  const profile = await NormalUser.findById(toObjectId(profileId))
    .select('fullName bloodGroup allergies chronicConditions emergencyContact emergencyContacts')
    .lean();
  if (!profile) throw new AppError(StatusCodes.NOT_FOUND, 'Profile not found');
  const contacts = profile.emergencyContacts?.length
    ? profile.emergencyContacts
    : profile.emergencyContact
      ? [{ name: 'Emergency contact', phone: profile.emergencyContact }]
      : [];
  return { profile, contacts };
};

/** GET emergency numbers + personal contacts (works offline-first in the app) */
const getEmergencyInfo = async (profileId: string) => {
  const { profile, contacts } = await emergencyInfo(profileId);
  return {
    emergencyNumbers: EMERGENCY_NUMBERS,
    emergencyContacts: contacts,
    medicalInfo: {
      bloodGroup: profile.bloodGroup,
      allergies: profile.allergies,
      chronicConditions: profile.chronicConditions,
    },
  };
};

const triggerSos = async (owner: TOwner, payload: TLocation & { message?: string }) => {
  const { profile, contacts } = await emergencyInfo(owner.profileId);
  const hasLocation = payload.latitude !== undefined && payload.longitude !== undefined;

  // one active alert per user: a new press updates it instead of creating duplicates
  const alert = await SosAlert.findOneAndUpdate(
    { normalUserId: toObjectId(owner.profileId), status: 'ACTIVE' },
    {
      $set: {
        user: toObjectId(owner.userId),
        message: payload.message,
        address: payload.address,
        accuracy: payload.accuracy,
        ...(hasLocation ? { location: { type: 'Point', coordinates: [payload.longitude, payload.latitude] } } : {}),
      },
      ...(hasLocation
        ? { $push: { locationHistory: { $each: [{ lat: payload.latitude, lng: payload.longitude, at: new Date() }], $slice: -100 } } }
        : {}),
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();

  const link = mapsLink(payload.latitude, payload.longitude);
  await notifyAdmins({
    type: 'SOS',
    template: 'SOS_ALERT',
    params: { name: profile.fullName, location: payload.address ?? link },
    data: { sosId: String(alert._id), mapsLink: link },
  });
  getIO()?.to(roleRoom(USER_ROLE.ADMIN)).emit('sos-alert', { ...alert, fullName: profile.fullName, mapsLink: link });

  return {
    alert,
    mapsLink: link,
    shareMessage: `SOS! ${profile.fullName} needs help.${link ? ` Location: ${link}` : ''}${payload.address ? ` (${payload.address})` : ''}`,
    emergencyNumbers: EMERGENCY_NUMBERS,
    emergencyContacts: contacts,
  };
};

/** live location sharing while the alert is active */
const updateLocation = async (profileId: string, id: string, payload: Required<Pick<TLocation, 'latitude' | 'longitude'>> & TLocation) => {
  const alert = await SosAlert.findOneAndUpdate(
    { _id: toObjectId(id), normalUserId: toObjectId(profileId), status: 'ACTIVE' },
    {
      $set: {
        location: { type: 'Point', coordinates: [payload.longitude, payload.latitude] },
        accuracy: payload.accuracy,
        ...(payload.address ? { address: payload.address } : {}),
      },
      $push: { locationHistory: { $each: [{ lat: payload.latitude, lng: payload.longitude, at: new Date() }], $slice: -100 } },
    },
    { new: true },
  ).lean();
  if (!alert) throw new AppError(StatusCodes.NOT_FOUND, 'No active SOS alert');
  getIO()?.to(roleRoom(USER_ROLE.ADMIN)).emit('sos-location', {
    _id: alert._id,
    latitude: payload.latitude,
    longitude: payload.longitude,
    mapsLink: mapsLink(payload.latitude, payload.longitude),
  });
  return alert;
};

const cancelMySos = async (profileId: string, id: string) => {
  const alert = await SosAlert.findOneAndUpdate(
    { _id: toObjectId(id), normalUserId: toObjectId(profileId), status: 'ACTIVE' },
    { $set: { status: 'CANCELLED', resolvedAt: new Date() } },
    { new: true },
  ).lean();
  if (!alert) throw new AppError(StatusCodes.NOT_FOUND, 'No active SOS alert');
  getIO()?.to(roleRoom(USER_ROLE.ADMIN)).emit('sos-updated', { _id: alert._id, status: alert.status });
  return alert;
};

const getMyAlerts = async (profileId: string) =>
  SosAlert.find({ normalUserId: toObjectId(profileId) }).select('-locationHistory').sort({ createdAt: -1 }).limit(50).lean();

/* ---------------- admin ---------------- */

const adminList = async (query: Record<string, unknown>) => {
  const p = getPagination(query, 20);
  const match: Record<string, unknown> = {};
  if (typeof query.status === 'string') match.status = query.status;
  const rx = searchRegex(query.searchTerm ?? query.search);
  const agg = await SosAlert.aggregate([
    { $match: match },
    { $sort: { status: 1, createdAt: -1 } },
    {
      $lookup: {
        from: 'normalusers',
        localField: 'normalUserId',
        foreignField: '_id',
        as: 'normalUser',
        pipeline: [{ $project: { fullName: 1, profile_image: 1, bloodGroup: 1, emergencyContacts: 1, emergencyContact: 1, membershipId: 1 } }],
      },
    },
    { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'account', pipeline: [{ $project: { email: 1, phone: 1 } }] } },
    { $set: { normalUser: { $first: '$normalUser' }, account: { $first: '$account' } } },
    ...(rx ? [{ $match: { $or: [{ 'normalUser.fullName': rx }, { 'account.phone': rx }, { address: rx }] } }] : []),
    {
      $set: {
        mapsLink: {
          $cond: [
            { $ifNull: ['$location.coordinates', false] },
            {
              $concat: [
                'https://maps.google.com/?q=',
                { $toString: { $arrayElemAt: ['$location.coordinates', 1] } },
                ',',
                { $toString: { $arrayElemAt: ['$location.coordinates', 0] } },
              ],
            },
            null,
          ],
        },
      },
    },
    { $project: { locationHistory: 0 } },
    facetPage(p),
  ]);
  return readFacet(agg, p);
};

const adminResolve = async (adminUserId: string, id: string, note?: string) => {
  const alert = await SosAlert.findOneAndUpdate(
    { _id: toObjectId(id), status: 'ACTIVE' },
    { $set: { status: 'RESOLVED', resolvedAt: new Date(), resolvedBy: toObjectId(adminUserId), resolutionNote: note } },
    { new: true },
  ).lean();
  if (!alert) throw new AppError(StatusCodes.NOT_FOUND, 'Active SOS alert not found');
  getIO()?.to(roleRoom(USER_ROLE.ADMIN)).emit('sos-updated', { _id: alert._id, status: alert.status });
  return alert;
};

export default { getEmergencyInfo, triggerSos, updateLocation, cancelMySos, getMyAlerts, adminList, adminResolve };
