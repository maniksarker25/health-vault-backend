import express from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { USER_ROLE } from '../user/user.const';
import V from './sos.validation';
import C from './sos.controller';

const router = express.Router();
const patient = auth(USER_ROLE.NORMALUSER);
const admin = auth(USER_ROLE.ADMIN);

router.get('/emergency-info', patient, C.info);
router.post('/', patient, validateRequest(V.trigger), C.trigger);
router.get('/my', patient, C.mine);
router.patch('/:id/location', patient, validateRequest(V.updateLocation), C.updateLocation);
router.patch('/:id/cancel', patient, C.cancel);

router.get('/admin', admin, C.adminList);
router.patch('/admin/:id/resolve', admin, validateRequest(V.resolve), C.adminResolve);

export const sosRoutes = router;
