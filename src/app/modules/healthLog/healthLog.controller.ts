import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import S from './healthLog.service';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });
const pid = (req: { user: { profileId?: string } }) => String(req.user.profileId);

export default {
  create: catchAsync(async (req, res) => {
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Health log created', data: await S.createHealthLog(pid(req), req.body) });
  }),
  list: catchAsync(async (req, res) => {
    const query = req.params.forWhom ? { ...req.query, forWhom: req.params.forWhom } : req.query;
    sendResponse(res, { ...ok('Health logs retrieved'), data: await S.getMyHealthLogs(pid(req), query) });
  }),
  trends: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Health trends'), data: await S.getTrends(pid(req), req.query) });
  }),
  update: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Health log updated'), data: await S.updateHealthLog(pid(req), req.params.id, req.body) });
  }),
  remove: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Health log deleted'), data: await S.deleteHealthLog(pid(req), req.params.id) });
  }),
};
