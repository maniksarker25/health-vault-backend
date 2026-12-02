import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { filePath } from '../../utils/fileUploader';
import S from './reminder.service';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });
const pid = (req: { user: { profileId?: string } }) => String(req.user.profileId);

export default {
  createReminder: catchAsync(async (req, res) => {
    const result = await S.createReminder(
      { userId: req.user.id, profileId: pid(req) },
      req.body,
      filePath(req, 'prescription_file'),
    );
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Reminder created', data: result });
  }),
  getMyReminders: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Reminders retrieved'), data: await S.getMyReminders(pid(req), req.query) });
  }),
  updateReminder: catchAsync(async (req, res) => {
    const result = await S.updateReminder(pid(req), req.params.id, req.body, filePath(req, 'prescription_file'));
    sendResponse(res, { ...ok('Reminder updated'), data: result });
  }),
  deleteReminder: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Reminder deleted'), data: await S.deleteReminder(pid(req), req.params.id) });
  }),
  recordIntake: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Dose recorded'), data: await S.recordIntake(pid(req), req.params.id, req.body) });
  }),
  getAdherence: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Adherence history'), data: await S.getAdherence(pid(req), req.query) });
  }),
  getToday: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok("Today's doses"), data: await S.getTodaySchedule(pid(req)) });
  }),
};
