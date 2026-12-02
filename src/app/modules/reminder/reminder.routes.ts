import express from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { USER_ROLE } from '../user/user.const';
import { uploadFile } from '../../utils/fileUploader';
import V from './reminder.validation';
import C from './reminder.controller';

const router = express.Router();
const patient = auth(USER_ROLE.NORMALUSER);

// create/update accept JSON, or multipart with "data" + optional "prescription_file"
router.post('/create-reminder', patient, uploadFile(), validateRequest(V.createReminderSchema), C.createReminder);
router.get('/my-reminders', patient, C.getMyReminders);
router.get('/today', patient, C.getToday);
router.get('/adherence', patient, C.getAdherence);
router.patch('/update-reminder/:id', patient, uploadFile(), validateRequest(V.updateReminderSchema), C.updateReminder);
router.delete('/delete-reminder/:id', patient, C.deleteReminder);
router.post('/:id/intake', patient, validateRequest(V.intakeSchema), C.recordIntake);

export const reminderRoutes = router;
