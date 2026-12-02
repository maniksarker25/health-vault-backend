import express from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { USER_ROLE } from '../user/user.const';
import { uploadFile } from '../../utils/fileUploader';
import V from './insurance.validation';
import C from './insurance.controller';

const router = express.Router();
const patient = auth(USER_ROLE.NORMALUSER);

router.post('/create', patient, uploadFile(), validateRequest(V.createInsurance), C.createInsurance);
router.get('/', patient, C.getMyInsurances); // ?forWhom=SELF|FAMILY
router.get('/:forWhom', patient, C.getMyInsurances);
router.patch('/:id', patient, uploadFile(), validateRequest(V.updateInsurance), C.updateInsurance);
router.delete('/:id', patient, C.deleteInsurance);

export const insuranceRoutes = router;
