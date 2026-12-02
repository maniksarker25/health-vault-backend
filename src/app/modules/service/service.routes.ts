import express from 'express';
import { StatusCodes } from 'http-status-codes';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { USER_ROLE } from '../user/user.const';
import V from './service.validation';
import S from './service.service';

const router = express.Router();
const manager = auth(USER_ROLE.ADMIN, USER_ROLE.PROVIDER);
const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });

router.post(
  '/create-service',
  manager,
  validateRequest(V.createServiceData),
  catchAsync(async (req, res) => {
    const data = await S.createService(req.user as { role: string; profileId?: string }, req.body);
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Service created successfully', data });
  }),
);
router.get(
  '/admin-service/:providerType',
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Services fetched successfully'), data: await S.getAdminServices(req.params.providerType) });
  }),
);
router.get(
  '/get-service-by-provider-type/:providerType',
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Services fetched successfully'), data: await S.getServiceByProviderType(req.params.providerType, req.query) });
  }),
);
router.get(
  '/my-created-service',
  auth(USER_ROLE.PROVIDER),
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Services fetched successfully'), data: await S.getMyCreatedServices(String(req.user.profileId)) });
  }),
);
router.get(
  '/admin/all',
  auth(USER_ROLE.ADMIN),
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Services fetched successfully'), data: await S.adminListServices(req.query) });
  }),
);
router.patch(
  '/update-service/:id',
  manager,
  validateRequest(V.updateServiceData),
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Service updated successfully'), data: await S.updatedService(req.user as { role: string; profileId?: string }, req.params.id, req.body) });
  }),
);
router.delete(
  '/delete-service/:id',
  manager,
  catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Service deleted successfully'), data: await S.deleteService(req.user as { role: string; profileId?: string }, req.params.id) });
  }),
);

export const serviceRoutes = router;
