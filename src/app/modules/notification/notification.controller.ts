import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import NotificationService from './notification.service';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });

const getMyNotifications = catchAsync(async (req, res) => {
  const result = await NotificationService.getMyNotifications(req.user.id, req.query);
  sendResponse(res, { ...ok('Notifications retrieved'), data: result });
});
const getUnreadCount = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Unread count'), data: await NotificationService.getUnreadCount(req.user.id) });
});
const markAllRead = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('All notifications marked as read'), data: await NotificationService.markAllRead(req.user.id) });
});
const markOneRead = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Notification marked as read'), data: await NotificationService.markOneRead(req.user.id, req.params.id) });
});
const deleteNotification = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Notification deleted'), data: await NotificationService.deleteNotification(req.user.id, req.params.id) });
});

const createCampaign = catchAsync(async (req, res) => {
  const result = await NotificationService.createCampaign(req.user.id, req.body);
  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: req.body.scheduledAt ? 'Notification scheduled' : 'Notification sent',
    data: result,
  });
});
const getCampaigns = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Campaigns retrieved'), data: await NotificationService.getCampaigns(req.query) });
});
const updateCampaign = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Campaign updated'), data: await NotificationService.updateCampaign(req.params.id, req.body) });
});
const cancelCampaign = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Campaign cancelled'), data: await NotificationService.cancelCampaign(req.params.id) });
});
const deleteCampaign = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Campaign deleted'), data: await NotificationService.deleteCampaign(req.params.id) });
});

export default {
  getMyNotifications,
  getUnreadCount,
  markAllRead,
  markOneRead,
  deleteNotification,
  createCampaign,
  getCampaigns,
  updateCampaign,
  cancelCampaign,
  deleteCampaign,
};
