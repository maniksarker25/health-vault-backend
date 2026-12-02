import { StatusCodes } from 'http-status-codes';
import { PipelineStage, Types } from 'mongoose';
import AppError from '../../errors/AppError';
import Appointment, { ACTIVE_STATUSES, TAppointmentStatus } from './appointment.model';
import Provider from '../provider/provider.model';
import Service from '../service/service.model';
import NormalUser from '../normalUser/normalUser.model';
import AvailabilityDay from '../availabilityDay/availabilityDay.model';
import AvailabilitySlot from '../availabilitySlot/availabilitySlot.model';
import { toObjectId } from '../../utils/objectId';
import { getPagination, facetPage, readFacet, searchRegex } from '../../utils/pagination';
import { tz } from '../../utils/time';
import { notifyAdmins, notifyProfiles } from '../notification/notification.dispatch';

const DAY_KEYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const fmt = (d: Date) => tz(d).format('DD/MM/YYYY HH:mm');

/** status update that keeps the double-booking flag consistent */
const statusSet = (status: TAppointmentStatus, extra: Record<string, unknown> = {}) => ({
  $set: { status, isActive: ACTIVE_STATUSES.includes(status), ...extra },
});

/** joins used by every list / detail view (each $lookup hits an _id index) */
const detailLookups = (): PipelineStage[] => [
  {
    $lookup: {
      from: 'normalusers',
      localField: 'normalUserId',
      foreignField: '_id',
      as: 'normalUser',
      pipeline: [
        { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'u', pipeline: [{ $project: { email: 1, phone: 1 } }] } },
        {
          $project: {
            fullName: 1,
            profile_image: 1,
            gender: 1,
            dateOfBirth: 1,
            bloodGroup: 1,
            email: { $first: '$u.email' },
            phone: { $first: '$u.phone' },
          },
        },
      ],
    },
  },
  {
    $lookup: {
      from: 'providers',
      localField: 'providerId',
      foreignField: '_id',
      as: 'provider',
      pipeline: [
        { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'u', pipeline: [{ $project: { email: 1, phone: 1 } }] } },
        { $lookup: { from: 'providertypes', localField: 'providerTypeId', foreignField: '_id', as: 't', pipeline: [{ $project: { key: 1, label: 1 } }] } },
        {
          $project: {
            fullName: 1,
            displayName: 1,
            profile_image: 1,
            address: 1,
            location: 1,
            specialization: 1,
            providerType: { $first: '$t' },
            email: { $first: '$u.email' },
            phone: { $first: '$u.phone' },
          },
        },
      ],
    },
  },
  {
    $lookup: {
      from: 'services',
      localField: 'serviceId',
      foreignField: '_id',
      as: 'service',
      pipeline: [{ $project: { title: 1, price: 1 } }],
    },
  },
  { $set: { normalUser: { $first: '$normalUser' }, provider: { $first: '$provider' }, service: { $first: '$service' } } },
];

const listAppointments = async (match: Record<string, unknown>, query: Record<string, unknown>, sortDir: 1 | -1 = -1) => {
  const p = getPagination(query);
  const rx = searchRegex(query.searchTerm ?? query.search);
  const pipeline: PipelineStage[] = [{ $match: match }, { $sort: { appointmentDateTime: sortDir } }];
  if (rx) {
    // searching names needs the joins first
    pipeline.push(...detailLookups(), {
      $match: { $or: [{ 'normalUser.fullName': rx }, { 'provider.fullName': rx }, { 'service.title': rx }, { reasonForVisit: rx }] },
    });
    pipeline.push(facetPage(p));
  } else {
    // otherwise count everything but join only the requested page
    pipeline.push({
      $facet: {
        data: [{ $skip: p.skip }, { $limit: p.limit }, ...detailLookups()] as PipelineStage.FacetPipelineStage[],
        total: [{ $count: 'count' }],
      },
    });
  }
  return readFacet(await Appointment.aggregate(pipeline), p);
};

/** status filter shared by patient / provider / admin lists */
const statusMatch = (query: Record<string, unknown>) => {
  const s = String(query.status ?? '');
  const now = new Date();
  if (s === 'upcoming') return { status: { $in: ACTIVE_STATUSES }, appointmentDateTime: { $gte: now } };
  if (s === 'past') return { $or: [{ appointmentDateTime: { $lt: now } }, { status: { $in: ['COMPLETED', 'CANCELLED'] } }] };
  if (s === 'active') return { status: { $in: ACTIVE_STATUSES } };
  if (['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'].includes(s)) return { status: s };
  return {};
};

const dateRange = (query: Record<string, unknown>) => {
  const r: Record<string, Date> = {};
  if (query.from) r.$gte = new Date(String(query.from));
  if (query.to) r.$lte = new Date(String(query.to));
  return Object.keys(r).length ? { appointmentDateTime: r } : {};
};

/* ---------------- patient ---------------- */

const assertWithinAvailability = async (providerId: Types.ObjectId, when: Date) => {
  const days = await AvailabilityDay.find({ providerId }).select('dayOfWeek').lean();
  if (!days.length) return; // provider did not configure availability -> any time
  const local = tz(when);
  const day = days.find((d) => d.dayOfWeek === DAY_KEYS[local.day()]);
  const time = local.format('HH:mm');
  const fits =
    day &&
    (await AvailabilitySlot.exists({ availabilityDayId: day._id, startTime: { $lte: time }, endTime: { $gt: time } }));
  if (!fits) throw new AppError(StatusCodes.BAD_REQUEST, 'The provider is not available at the selected time');
};

const createAppointment = async (
  profileId: string,
  payload: { providerId: string; serviceId: string; reasonForVisit: string; appointmentDateTime: Date },
) => {
  const providerId = toObjectId(payload.providerId, 'providerId');
  const serviceId = toObjectId(payload.serviceId, 'serviceId');
  const when = new Date(payload.appointmentDateTime);
  when.setSeconds(0, 0);
  if (when.getTime() < Date.now() + 5 * 60 * 1000) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'Appointment time must be in the future');
  }

  const [providerRows, service, patient] = await Promise.all([
    Provider.aggregate([
      { $match: { _id: providerId, approvalStatus: 'APPROVED', isActive: true } },
      { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'u', pipeline: [{ $project: { isBlocked: 1 } }] } },
      { $match: { 'u.isBlocked': false } },
      { $project: { serviceId: 1, fullName: 1 } },
    ]),
    Service.findOne({ _id: serviceId, isDeleted: false }).select('providerId isAdminCreated').lean(),
    NormalUser.findById(toObjectId(profileId)).select('fullName').lean(),
  ]);
  const provider = providerRows[0];
  if (!provider) throw new AppError(StatusCodes.BAD_REQUEST, 'Provider not found or not available');
  if (!patient) throw new AppError(StatusCodes.NOT_FOUND, 'Patient profile not found');
  const offers =
    service &&
    ((service.providerId && String(service.providerId) === String(providerId)) ||
      (service.isAdminCreated && provider.serviceId?.some((s: Types.ObjectId) => String(s) === String(serviceId))));
  if (!offers) throw new AppError(StatusCodes.BAD_REQUEST, 'The provider does not offer the selected service');

  await assertWithinAvailability(providerId, when);

  let appointment;
  try {
    appointment = await Appointment.create({
      normalUserId: toObjectId(profileId),
      providerId,
      serviceId,
      reasonForVisit: payload.reasonForVisit,
      appointmentDateTime: when,
      status: 'PENDING',
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw new AppError(StatusCodes.CONFLICT, 'This time slot is already booked. Please choose another time.');
    }
    throw error;
  }

  const notice = {
    type: 'APPOINTMENT' as const,
    template: 'APPOINTMENT_REQUESTED' as const,
    params: { patient: patient.fullName, date: fmt(when) },
    data: { appointmentId: String(appointment._id) },
    preference: 'appointments' as const,
  };
  await Promise.all([notifyProfiles([providerId], notice), notifyAdmins(notice)]);
  return getAppointmentDetail({ _id: appointment._id });
};

const getAppointmentDetail = async (match: Record<string, unknown>) => {
  const [result] = await Appointment.aggregate([{ $match: match }, ...detailLookups()]);
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Appointment not found');
  return result;
};

const getMyAppointments = (profileId: string, query: Record<string, unknown>) =>
  listAppointments(
    { normalUserId: toObjectId(profileId), ...statusMatch(query), ...dateRange(query) },
    query,
    query.status === 'upcoming' ? 1 : -1,
  );

const getMyAppointment = (profileId: string, id: string) =>
  getAppointmentDetail({ _id: toObjectId(id), normalUserId: toObjectId(profileId) });

const cancelByPatient = async (profileId: string, id: string, reason?: string) => {
  const appointment = await Appointment.findOneAndUpdate(
    { _id: toObjectId(id), normalUserId: toObjectId(profileId), status: { $in: ACTIVE_STATUSES } },
    statusSet('CANCELLED', { cancelledBy: 'PATIENT', cancellationReason: reason }),
    { new: true },
  ).lean();
  if (!appointment) throw new AppError(StatusCodes.NOT_FOUND, 'Active appointment not found');
  const patient = await NormalUser.findById(appointment.normalUserId).select('fullName').lean();
  await notifyProfiles([appointment.providerId], {
    type: 'APPOINTMENT',
    template: 'APPOINTMENT_CANCELLED_BY_PATIENT',
    params: { patient: patient?.fullName, date: fmt(appointment.appointmentDateTime) },
    data: { appointmentId: String(appointment._id) },
    preference: 'appointments',
  });
  return appointment;
};

/** iCalendar file so the app / browser can add the appointment to any calendar */
const getCalendarFile = async (profileId: string, id: string) => {
  const a = await getMyAppointment(profileId, id);
  const toIcs = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = new Date(a.appointmentDateTime);
  const end = new Date(start.getTime() + (a.durationMinutes ?? 30) * 60 * 1000);
  const esc = (s?: string) => String(s ?? '').replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
  const providerName = a.provider?.displayName || a.provider?.fullName || 'Provider';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Health Vault//Appointments//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${a._id}@healthvault`,
    `DTSTAMP:${toIcs(new Date())}`,
    `DTSTART:${toIcs(start)}`,
    `DTEND:${toIcs(end)}`,
    `SUMMARY:${esc(`${a.service?.title ?? 'Appointment'} – ${providerName}`)}`,
    `DESCRIPTION:${esc(a.reasonForVisit)}`,
    `LOCATION:${esc(a.provider?.address)}`,
    `STATUS:${a.status === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT1H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Appointment reminder',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
};

/* ---------------- provider ---------------- */

const getProviderAppointments = (providerId: string, query: Record<string, unknown>) =>
  listAppointments(
    { providerId: toObjectId(providerId), ...statusMatch(query), ...dateRange(query) },
    query,
    query.status === 'upcoming' ? 1 : -1,
  );

const getProviderAppointment = (providerId: string, id: string) =>
  getAppointmentDetail({ _id: toObjectId(id), providerId: toObjectId(providerId) });

const ALLOWED_TRANSITIONS: Record<string, TAppointmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'COMPLETED'],
  CONFIRMED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const changeStatus = async (
  match: Record<string, unknown>,
  status: TAppointmentStatus,
  by: 'PROVIDER' | 'ADMIN',
  reason?: string,
) => {
  const current = await Appointment.findOne(match).select('status').lean();
  if (!current) throw new AppError(StatusCodes.NOT_FOUND, 'Appointment not found');
  if (by === 'PROVIDER' && !ALLOWED_TRANSITIONS[current.status].includes(status)) {
    throw new AppError(StatusCodes.BAD_REQUEST, `Cannot change a ${current.status} appointment to ${status}`);
  }
  let updated;
  try {
    updated = await Appointment.findOneAndUpdate(
      { ...match, status: current.status },
      statusSet(status, status === 'CANCELLED' ? { cancelledBy: by, cancellationReason: reason } : {}),
      { new: true },
    ).lean();
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw new AppError(StatusCodes.CONFLICT, 'Another active appointment already uses this time slot');
    }
    throw error;
  }
  if (!updated) throw new AppError(StatusCodes.CONFLICT, 'Appointment was changed by someone else, reload and retry');
  await notifyProfiles([updated.normalUserId], {
    type: 'APPOINTMENT',
    template: 'APPOINTMENT_STATUS',
    params: { status, date: fmt(updated.appointmentDateTime) },
    data: { appointmentId: String(updated._id), status },
    preference: 'appointments',
  });
  return updated;
};

const providerUpdateStatus = (providerId: string, id: string, status: TAppointmentStatus, reason?: string) =>
  changeStatus({ _id: toObjectId(id), providerId: toObjectId(providerId) }, status, 'PROVIDER', reason);

/* ---------------- admin ---------------- */

const getAllAppointments = (query: Record<string, unknown>) => {
  const match: Record<string, unknown> = { ...statusMatch(query), ...dateRange(query) };
  if (typeof query.providerId === 'string') match.providerId = toObjectId(query.providerId);
  if (typeof query.normalUserId === 'string') match.normalUserId = toObjectId(query.normalUserId);
  return listAppointments(match, query);
};

const getAppointmentById = (id: string) => getAppointmentDetail({ _id: toObjectId(id) });

const updateStatusAppointment = (id: string, status: TAppointmentStatus, reason?: string) =>
  changeStatus({ _id: toObjectId(id) }, status, 'ADMIN', reason);

const deleteAppointment = async (id: string) => {
  const result = await Appointment.findByIdAndDelete(toObjectId(id)).lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'Appointment not found');
  return { _id: result._id };
};

const AppointmentServices = {
  createAppointment,
  getMyAppointments,
  getMyAppointment,
  cancelByPatient,
  getCalendarFile,
  getProviderAppointments,
  getProviderAppointment,
  providerUpdateStatus,
  getAllAppointments,
  getAppointmentById,
  updateStatusAppointment,
  deleteAppointment,
  fmt,
};
export default AppointmentServices;
