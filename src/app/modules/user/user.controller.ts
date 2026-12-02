import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { filePath } from '../../utils/fileUploader';
import { UserServices } from './user.service';
import UserGdpr from './user.gdpr';

const createUser = catchAsync(async (req, res) => {
  const result = await UserServices.createUserIntoDB(req.body, {
    profile_image: filePath(req, 'profile_image'),
    identification_images: filePath(req, 'identification_images'),
  });
  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: result.emailSent
      ? 'Registered successfully. A verification code was sent to your email.'
      : 'Registered successfully, but the verification email could not be sent. Use resend OTP.',
    data: result,
  });
});

const getMe = catchAsync(async (req, res) => {
  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'User found',
    data: await UserServices.getMeFromDb(req.user.id),
  });
});

const updateMyProfile = catchAsync(async (req, res) => {
  const result = await UserServices.updateMyProfileIntoDB(
    req.user.id,
    req.user.role,
    req.body ?? {},
    filePath(req, 'profile_image'),
  );
  sendResponse(res, { statusCode: StatusCodes.OK, success: true, message: 'Profile updated successfully', data: result });
});

const updateSettings = catchAsync(async (req, res) => {
  const result = await UserServices.updateSettings(req.user.id, req.body);
  sendResponse(res, { statusCode: StatusCodes.OK, success: true, message: 'Settings updated', data: result });
});

const exportMyData = catchAsync(async (req, res) => {
  const result = await UserGdpr.exportUserData(req.user.id);
  res.setHeader('Content-Disposition', `attachment; filename="health-vault-data-${req.user.id}.json"`);
  sendResponse(res, { statusCode: StatusCodes.OK, success: true, message: 'Your personal data export', data: result });
});

export const UserControllers = { createUser, getMe, updateMyProfile, updateSettings, exportMyData };
