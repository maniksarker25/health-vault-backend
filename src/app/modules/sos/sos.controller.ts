import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import S from './sos.service';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });
const pid = (req: { user: { profileId?: string } }) => String(req.user.profileId);

export default {
  info: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Emergency information'), data: await S.getEmergencyInfo(pid(req)) });
  }),
  trigger: catchAsync(async (req, res) => {
    const result = await S.triggerSos({ userId: req.user.id, profileId: pid(req) }, req.body);
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'SOS alert sent', data: result });
  }),
  updateLocation: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Location updated'), data: await S.updateLocation(pid(req), req.params.id, req.body) });
  }),
  cancel: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('SOS cancelled'), data: await S.cancelMySos(pid(req), req.params.id) });
  }),
  mine: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('SOS history'), data: await S.getMyAlerts(pid(req)) });
  }),
  adminList: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('SOS alerts'), data: await S.adminList(req.query) });
  }),
  adminResolve: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('SOS resolved'), data: await S.adminResolve(req.user.id, req.params.id, req.body.resolutionNote) });
  }),
};
