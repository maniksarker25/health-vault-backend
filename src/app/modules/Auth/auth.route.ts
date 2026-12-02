import express from 'express';
import validateRequest from '../../middlewares/validateRequest';
import { AuthValidation as V } from './auth.validation';
import { AuthControllers as C } from './auth.controller';
import auth from '../../middlewares/auth';
import { USER_ROLE } from '../user/user.const';

const router = express.Router();
const anyRole = auth(USER_ROLE.ADMIN, USER_ROLE.NORMALUSER, USER_ROLE.PROVIDER);

router.post('/login', validateRequest(V.loginValidationSchema), C.loginUser);
router.post('/admin/login', validateRequest(V.loginValidationSchema), C.loginAdmin);
router.post('/refresh-token', validateRequest(V.refreshValidationSchema), C.refreshToken);
router.post('/logout', anyRole, validateRequest(V.logoutValidationSchema), C.logout);
router.post('/change-password', anyRole, validateRequest(V.passwordChangeValidationSchema), C.changePassword);
router.post('/forgot-password', validateRequest(V.forgotPasswordValidationSchema), C.forgotPassword);
router.post('/resend-otp', validateRequest(V.resendOtpValidationSchema), C.resendOtp);
router.post('/verify-otp', validateRequest(V.verifyOTPValidationSchema), C.verifyOTP);
router.post('/verify-email-otp', validateRequest(V.verifyOTPValidationSchema), C.verifyEmailOTP);
router.post('/reset-password', validateRequest(V.resetPasswordValidationSchema), C.resetPassword);
router.patch('/block-toggle/:id', auth(USER_ROLE.ADMIN), C.blockToggle);
router.get('/admin/me', auth(USER_ROLE.ADMIN), C.getMe);
// GDPR: right to erasure (password confirmation required)
router.delete('/delete-me', anyRole, validateRequest(V.deleteMeValidationSchema), C.deleteMe);

export const AuthRoutes = router;
