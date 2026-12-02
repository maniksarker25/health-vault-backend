import express from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { USER_ROLE } from '../user/user.const';
import V from './healthLog.validation';
import C from './healthLog.controller';

const router = express.Router();
const patient = auth(USER_ROLE.NORMALUSER);

router.post('/create', patient, validateRequest(V.createHealthLog), C.create);
router.get('/', patient, C.list); // ?forWhom&from&to&page&limit
router.get('/trends', patient, C.trends); // ?forWhom&metrics=systolic,weight&groupBy=day|week|month&from&to
router.get('/:forWhom(SELF|FAMILY)', patient, C.list);
router.patch('/:id', patient, validateRequest(V.updateHealthLog), C.update);
router.delete('/:id', patient, C.remove);

export const healthLogRoutes = router;
