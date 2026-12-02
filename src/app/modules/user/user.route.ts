import express from 'express';
import { UserControllers } from './user.controller';
import validateRequest from '../../middlewares/validateRequest';
import { UserValidation } from './user.validation';
import { uploadFile } from '../../utils/fileUploader';
import auth from '../../middlewares/auth';
import { USER_ROLE } from './user.const';

const router = express.Router();
const anyRole = auth(USER_ROLE.NORMALUSER, USER_ROLE.ADMIN, USER_ROLE.PROVIDER);

// multipart/form-data: field "data" (JSON) + optional profile_image,
// providers must also send identification_images
router.post(
  '/register',
  uploadFile(),
  validateRequest(UserValidation.registerUserValidationSchema),
  UserControllers.createUser,
);
router.get('/getMe', anyRole, UserControllers.getMe);
router.get('/getMeNormalUser', auth(USER_ROLE.NORMALUSER), UserControllers.getMe);
router.patch('/updateMe', anyRole, uploadFile(), UserControllers.updateMyProfile);
router.patch(
  '/settings',
  anyRole,
  validateRequest(UserValidation.settingsValidationSchema),
  UserControllers.updateSettings,
);
// GDPR: right of access / data portability
router.get('/export-my-data', anyRole, UserControllers.exportMyData);

export const UserRoutes = router;
