import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import S from './appointment.service';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });
const pid = (req: { user: { profileId?: string } }) => String(req.user.profileId);

export default {
  createAppointment: catchAsync(async (req, res) => {
    const result = await S.createAppointment(pid(req), req.body);
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Appointment requested successfully', data: result });
  }),
  getMyAppointments: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Appointments retrieved'), data: await S.getMyAppointments(pid(req), req.query) });
  }),
  getMyAppointment: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Appointment retrieved'), data: await S.getMyAppointment(pid(req), req.params.id) });
  }),
  cancelMyAppointment: catchAsync(async (req, res) => {
    const result = await S.cancelByPatient(pid(req), req.params.id, req.body.cancellationReason);
    sendResponse(res, { ...ok('Appointment cancelled'), data: result });
  }),
  calendar: catchAsync(async (req, res) => {
    const ics = await S.getCalendarFile(pid(req), req.params.id);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="appointment-${req.params.id}.ics"`);
    res.send(ics);
  }),
  getProviderAppointments: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Appointments retrieved'), data: await S.getProviderAppointments(pid(req), req.query) });
  }),
  getProviderAppointment: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Appointment retrieved'), data: await S.getProviderAppointment(pid(req), req.params.id) });
  }),
  providerUpdateStatus: catchAsync(async (req, res) => {
    const result = await S.providerUpdateStatus(pid(req), req.params.id, req.body.status, req.body.cancellationReason);
    sendResponse(res, { ...ok('Appointment status updated'), data: result });
  }),
  getAllAppointments: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Appointments retrieved'), data: await S.getAllAppointments(req.query) });
  }),
  getAppointmentById: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Appointment retrieved'), data: await S.getAppointmentById(req.params.id) });
  }),
  updateStatusAppointment: catchAsync(async (req, res) => {
    const result = await S.updateStatusAppointment(req.params.id, req.body.status, req.body.cancellationReason);
    sendResponse(res, { ...ok('Appointment status updated'), data: result });
  }),
  deleteAppointment: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Appointment deleted'), data: await S.deleteAppointment(req.params.id) });
  }),
};
