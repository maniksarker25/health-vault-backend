import express from 'express';
import { StatusCodes } from 'http-status-codes';
import auth from '../../middlewares/auth';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { USER_ROLE } from '../user/user.const';
import S from './normalUser.service';

const router = express.Router();
const admin = auth(USER_ROLE.ADMIN);
const patient = auth(USER_ROLE.NORMALUSER);
const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });

// patient
router.get(
  '/home',
  patient,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Home dashboard'), data: await S.getHome(req.user.id, String(req.user.profileId)) });
  }),
);
router.get(
  '/health-card',
  patient,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Digital health card'), data: await S.getHealthCard(String(req.user.profileId)) });
  }),
);

// admin  (?status=active|blocked &searchTerm &gender &bloodGroup &page &limit)
const list = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Users retrieved'), data: await S.getAllNormalUsers(req.query) });
});
router.get('/', admin, list);
router.get('/active', admin, (req, res, next) => {
  req.query.status = 'active';
  list(req, res, next);
});
router.get('/blocked', admin, (req, res, next) => {
  req.query.status = 'blocked';
  list(req, res, next);
});
router.get(
  '/:id',
  admin,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('User retrieved'), data: await S.getSingleNormalUserProfile(req.params.id) });
  }),
);

export const normalUserRoutes = router;
