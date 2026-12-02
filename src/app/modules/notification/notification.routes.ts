import express from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { USER_ROLE } from '../user/user.const';
import NotificationController from './notification.controller';
import NotificationValidation from './notification.validation';

const router = express.Router();
const anyRole = auth(USER_ROLE.ADMIN, USER_ROLE.NORMALUSER, USER_ROLE.PROVIDER);

// in-app notifications of the logged in user
router.get('/get-notifications', anyRole, NotificationController.getMyNotifications);
router.get('/unread-count', anyRole, NotificationController.getUnreadCount);
router.patch('/see-notifications', anyRole, NotificationController.markAllRead);
router.patch('/read/:id', anyRole, NotificationController.markOneRead);
router.delete('/delete-notification/:id', anyRole, NotificationController.deleteNotification);

// admin push notification management (send now / schedule)
router.post(
  '/campaigns',
  auth(USER_ROLE.ADMIN),
  validateRequest(NotificationValidation.createCampaign),
  NotificationController.createCampaign,
);
router.get('/campaigns', auth(USER_ROLE.ADMIN), NotificationController.getCampaigns);
router.patch(
  '/campaigns/:id',
  auth(USER_ROLE.ADMIN),
  validateRequest(NotificationValidation.updateCampaign),
  NotificationController.updateCampaign,
);
router.patch('/campaigns/:id/cancel', auth(USER_ROLE.ADMIN), NotificationController.cancelCampaign);
router.delete('/campaigns/:id', auth(USER_ROLE.ADMIN), NotificationController.deleteCampaign);

export const notificationRoutes = router;
