import { StatusCodes } from 'http-status-codes';
import { PipelineStage } from 'mongoose';
import QRCode from 'qrcode';
import AppError from '../../errors/AppError';
import NormalUser from './normalUser.model';
import { toObjectId } from '../../utils/objectId';
import { getPagination, readFacet, searchRegex } from '../../utils/pagination';
import Appointment from '../appointment/appointment.model';
import Insurance from '../insurance/insurance.model';
import HealthLogServices from '../healthLog/healthLog.service';
import ReminderServices from '../reminder/reminder.service';
import Notification from '../notification/notification.model';
import SosAlert from '../sos/sos.model';
import { User } from '../user/user.model';

const accountLookup: PipelineStage[] = [
  {
    $lookup: {
      from: 'users',
      localField: 'user',
      foreignField: '_id',
      as: 'account',
      pipeline: [{ $project: { email: 1, phone: 1, isBlocked: 1, isVerifyEmailOTPVerified: 1, language: 1, lastLoginAt: 1, createdAt: 1 } }],
    },
  },
  { $set: { account: { $first: '$account' } } },
];

/* ---------------- admin ---------------- */

/** ?status=active|blocked &searchTerm (name, membership id, ID number, email, phone) */
const getAllNormalUsers = async (query: Record<string, unknown>) => {
  const p = getPagination(query);
  const rx = searchRegex(query.searchTerm ?? query.search);
  const accountFilter: Record<string, unknown> = {};
  if (query.status === 'active') accountFilter['account.isBlocked'] = false;
  if (query.status === 'blocked') accountFilter['account.isBlocked'] = true;

  const pre: PipelineStage[] = [];
  if (typeof query.gender === 'string') pre.push({ $match: { gender: query.gender } });
  if (typeof query.bloodGroup === 'string') pre.push({ $match: { bloodGroup: query.bloodGroup } });
  pre.push({ $sort: { createdAt: -1 } });
  const project = { $project: { fullName: 1, profile_image: 1, gender: 1, bloodGroup: 1, dateOfBirth: 1, membershipId: 1, address: 1, createdAt: 1, account: 1 } };
  const needsAccountFirst = !!rx || Object.keys(accountFilter).length > 0;

  const pipeline: PipelineStage[] = needsAccountFirst
    ? [
        ...pre,
        ...accountLookup,
        {
          $match: {
            ...accountFilter,
            ...(rx
              ? { $or: [{ fullName: rx }, { membershipId: rx }, { identificationNumber: rx }, { 'account.email': rx }, { 'account.phone': rx }] }
              : {}),
          },
        },
        { $facet: { data: [{ $skip: p.skip }, { $limit: p.limit }, project], total: [{ $count: 'count' }] } },
      ]
    : [
        ...pre,
        // no account filter: paginate first, join only the visible page
        {
          $facet: {
            data: [{ $skip: p.skip }, { $limit: p.limit }, ...(accountLookup as PipelineStage.FacetPipelineStage[]), project],
            total: [{ $count: 'count' }],
          },
        },
      ];
  const agg = await NormalUser.aggregate(pipeline);
  return readFacet(agg, p);
};

const getSingleNormalUserProfile = async (profileId: string) => {
  const [result] = await NormalUser.aggregate([
    { $match: { _id: toObjectId(profileId) } },
    ...accountLookup,
    {
      $lookup: {
        from: 'appointments',
        localField: '_id',
        foreignField: 'normalUserId',
        as: 'appointmentStats',
        pipeline: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
      },
    },
    {
      $lookup: {
        from: 'medicalfiles',
        localField: '_id',
        foreignField: 'normalUserId',
        as: 'documents',
        pipeline: [{ $sort: { createdAt: -1 } }, { $limit: 50 }, { $project: { shareToken: 0 } }],
      },
    },
    {
      $lookup: {
        from: 'insurances',
        localField: '_id',
        foreignField: 'normalUserId',
        as: 'insurances',
        pipeline: [{ $project: { expiryRemindersSent: 0 } }, { $sort: { expiryDate: 1 } }],
      },
    },
  ]);
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'User not found');
  return result;
};

/* ---------------- patient ---------------- */

/** digital health card: essential medical info + QR code (data URL) */
const getHealthCard = async (profileId: string) => {
  const profile = await NormalUser.findById(toObjectId(profileId))
    .select('fullName profile_image dateOfBirth gender bloodGroup membershipId allergies chronicConditions emergencyContact emergencyContacts identificationNumber user')
    .lean();
  if (!profile) throw new AppError(StatusCodes.NOT_FOUND, 'Profile not found');
  const [insurance, account] = await Promise.all([
    Insurance.findOne({ normalUserId: profile._id, forWhom: 'SELF', expiryDate: { $gte: new Date() } })
      .sort({ expiryDate: 1 })
      .select('name number insuranceProvider expiryDate')
      .lean(),
    User.findById(profile.user).select('phone').lean(),
  ]);
  const card = {
    name: profile.fullName,
    membershipId: profile.membershipId,
    dateOfBirth: profile.dateOfBirth,
    gender: profile.gender,
    bloodGroup: profile.bloodGroup,
    allergies: profile.allergies ?? [],
    chronicConditions: profile.chronicConditions ?? [],
    emergencyContacts: profile.emergencyContacts?.length
      ? profile.emergencyContacts
      : profile.emergencyContact
        ? [{ name: 'Emergency contact', phone: profile.emergencyContact }]
        : [],
    phone: account?.phone,
    insurance: insurance ?? null,
  };
  // the QR holds the same essential info so first responders can read it offline
  const qrPayload = JSON.stringify({
    t: 'HV-CARD',
    id: card.membershipId,
    n: card.name,
    dob: card.dateOfBirth,
    bg: card.bloodGroup,
    al: card.allergies,
    cc: card.chronicConditions,
    ec: card.emergencyContacts.slice(0, 2),
    ins: insurance ? `${insurance.insuranceProvider} ${insurance.number}` : undefined,
  });
  const qrCode = await QRCode.toDataURL(qrPayload, { errorCorrectionLevel: 'M', margin: 1, width: 320 });
  return { ...card, profile_image: profile.profile_image, qrCode };
};

/** home dashboard: a fixed number of indexed queries in parallel (no N+1) */
const getHome = async (userId: string, profileId: string) => {
  const normalUserId = toObjectId(profileId);
  const now = new Date();
  const in30Days = new Date(now.getTime() + 30 * 24 * 3600 * 1000);

  const [profile, todayDoses, upcomingAppointments, latestHealthLog, expiringInsurances, unreadNotifications, activeSos] =
    await Promise.all([
      NormalUser.findById(normalUserId).select('fullName profile_image membershipId bloodGroup').lean(),
      ReminderServices.getTodaySchedule(profileId),
      Appointment.aggregate([
        { $match: { normalUserId, isActive: true, appointmentDateTime: { $gte: now } } },
        { $sort: { appointmentDateTime: 1 } },
        { $limit: 3 },
        {
          $lookup: {
            from: 'providers',
            localField: 'providerId',
            foreignField: '_id',
            as: 'provider',
            pipeline: [{ $project: { fullName: 1, displayName: 1, profile_image: 1, address: 1, specialization: 1 } }],
          },
        },
        { $lookup: { from: 'services', localField: 'serviceId', foreignField: '_id', as: 'service', pipeline: [{ $project: { title: 1, price: 1 } }] } },
        { $set: { provider: { $first: '$provider' }, service: { $first: '$service' } } },
      ]),
      HealthLogServices.getLatest(profileId),
      Insurance.find({ normalUserId, expiryDate: { $gte: now, $lte: in30Days } })
        .select('name insuranceProvider expiryDate forWhom familyMemberName')
        .sort({ expiryDate: 1 })
        .lean(),
      Notification.countDocuments({ user: toObjectId(userId), isRead: false }),
      SosAlert.findOne({ normalUserId, status: 'ACTIVE' }).select('_id createdAt').lean(),
    ]);
  if (!profile) throw new AppError(StatusCodes.NOT_FOUND, 'Profile not found');

  return {
    profile,
    healthCard: { membershipId: profile.membershipId, bloodGroup: profile.bloodGroup },
    reminders: {
      today: todayDoses,
      remaining: todayDoses.filter((d) => d.status === 'UPCOMING').length,
      taken: todayDoses.filter((d) => d.status === 'TAKEN').length,
    },
    upcomingAppointments,
    latestHealthLog,
    expiringInsurances,
    unreadNotifications,
    activeSos,
  };
};

export default { getAllNormalUsers, getSingleNormalUserProfile, getHealthCard, getHome };
