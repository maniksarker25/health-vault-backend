import express from 'express';
import { z } from 'zod';
import { StatusCodes } from 'http-status-codes';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { USER_ROLE } from '../user/user.const';
import S from './support.service';

const router = express.Router();
const member = auth(USER_ROLE.NORMALUSER, USER_ROLE.PROVIDER);
const admin = auth(USER_ROLE.ADMIN);
const textBody = z.object({ body: z.object({ text: z.string().trim().min(1).max(2000) }) });
const statusBody = z.object({ body: z.object({ status: z.enum(['OPEN', 'CLOSED']) }) });
const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });

// user / provider: own conversation with the support team
router.get(
  '/my-conversation',
  member,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Conversation'), data: await S.getMyConversation(req.user.id, req.user.role, req.query) });
  }),
);
router.post(
  '/messages',
  member,
  validateRequest(textBody),
  catchAsync(async (req, res) => {
    const data = await S.sendUserMessage(req.user.id, req.user.role, req.body.text);
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Message sent', data });
  }),
);

// admin inbox
router.get(
  '/admin/conversations',
  admin,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Conversations'), data: await S.adminListConversations(req.query) });
  }),
);
router.get(
  '/admin/unread',
  admin,
  catchAsync(async (_req, res) => {
    sendResponse(res, { ...ok('Unread support messages'), data: await S.adminUnreadTotal() });
  }),
);
router.get(
  '/admin/conversations/:id/messages',
  admin,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Messages'), data: await S.adminGetMessages(req.params.id, req.query) });
  }),
);
router.post(
  '/admin/conversations/:id/messages',
  admin,
  validateRequest(textBody),
  catchAsync(async (req, res) => {
    const data = await S.adminReply(req.user.id, req.params.id, req.body.text);
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Reply sent', data });
  }),
);
router.patch(
  '/admin/conversations/:id/status',
  admin,
  validateRequest(statusBody),
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Status updated'), data: await S.adminSetStatus(req.params.id, req.body.status) });
  }),
);

export const supportRoutes = router;
