import express from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { USER_ROLE } from '../user/user.const';
import { uploadFile } from '../../utils/fileUploader';
import V from './provider.validation';
import C from './provider.controller';

const router = express.Router();
const admin = auth(USER_ROLE.ADMIN);

// admin management (declared before "/:id")
router.get('/admin/all', admin, C.adminList); // ?approvalStatus&isActive&isBlocked&providerTypeId&searchTerm
router.post('/admin', admin, uploadFile(), validateRequest(V.adminCreate), C.adminCreate);
router.get('/admin/:id', admin, C.adminGet);
router.patch('/admin/:id', admin, uploadFile(), validateRequest(V.adminUpdate), C.adminUpdate);
router.patch('/admin/:id/approval', admin, validateRequest(V.approval), C.approval);
router.delete('/admin/:id', admin, C.adminDelete);

// public directory (approved providers only)
// ?searchTerm&providerTypeId&providerType=DOCTOR&specialization&location&language&serviceId&sortBy=newest|name|experience
router.get('/all-providers', C.getAllProviders);
router.get('/:id', C.getSingleProvider);

export const providerRoutes = router;
