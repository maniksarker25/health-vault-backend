import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { filePath } from '../../utils/fileUploader';
import S from './provider.service';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });

export default {
  getAllProviders: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Providers retrieved'), data: await S.getAllProviders(req.query) });
  }),
  getSingleProvider: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Provider retrieved'), data: await S.getSingleProvider(req.params.id) });
  }),
  adminList: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Providers retrieved'), data: await S.adminGetProviders(req.query) });
  }),
  adminGet: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Provider retrieved'), data: await S.adminGetProvider(req.params.id) });
  }),
  approval: catchAsync(async (req, res) => {
    const result = await S.setApproval(req.params.id, req.body.status, req.body.reason);
    sendResponse(res, { ...ok(`Provider ${req.body.status.toLowerCase()}`), data: result });
  }),
  adminCreate: catchAsync(async (req, res) => {
    const result = await S.adminCreateProvider(req.body, filePath(req, 'profile_image'));
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Provider created', data: result });
  }),
  adminUpdate: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Provider updated'), data: await S.adminUpdateProvider(req.params.id, req.body, filePath(req, 'profile_image')) });
  }),
  adminDelete: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Provider deleted'), data: await S.adminDeleteProvider(req.params.id) });
  }),
};
