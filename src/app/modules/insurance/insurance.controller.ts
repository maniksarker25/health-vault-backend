import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { filePath } from '../../utils/fileUploader';
import S from './insurance.service';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });
const pid = (req: { user: { profileId?: string } }) => String(req.user.profileId);

export default {
  createInsurance: catchAsync(async (req, res) => {
    const result = await S.createInsurance(
      { userId: req.user.id, profileId: pid(req) },
      req.body,
      filePath(req, 'insurance_Photo'),
    );
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Insurance created successfully', data: result });
  }),
  updateInsurance: catchAsync(async (req, res) => {
    const result = await S.updateInsurance(pid(req), req.params.id, req.body, filePath(req, 'insurance_Photo'));
    sendResponse(res, { ...ok('Insurance updated successfully'), data: result });
  }),
  deleteInsurance: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Insurance deleted successfully'), data: await S.deleteInsurance(pid(req), req.params.id) });
  }),
  getMyInsurances: catchAsync(async (req, res) => {
    const forWhom = req.params.forWhom ?? (req.query.forWhom as string | undefined);
    sendResponse(res, { ...ok('Insurances retrieved successfully'), data: await S.getMyInsurances(pid(req), forWhom) });
  }),
};
