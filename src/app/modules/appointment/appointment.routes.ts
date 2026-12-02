import express from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { USER_ROLE } from '../user/user.const';
import V from './appointment.validation';
import C from './appointment.controller';

const router = express.Router();
const patient = auth(USER_ROLE.NORMALUSER);
const provider = auth(USER_ROLE.PROVIDER);
const admin = auth(USER_ROLE.ADMIN);

// patient  (?status=upcoming|past|active|PENDING|CONFIRMED|COMPLETED|CANCELLED)
router.post('/create-appointment', patient, validateRequest(V.createAppointmentData), C.createAppointment);
router.get('/my-appointments', patient, C.getMyAppointments);
router.get('/my-appointments/:id', patient, C.getMyAppointment);
router.get('/my-appointments/:id/calendar.ics', patient, C.calendar);
router.patch('/cancel/:id', patient, validateRequest(V.cancel), C.cancelMyAppointment);

// provider
router.get('/provider-appointments', provider, C.getProviderAppointments);
router.get('/provider-appointments/:id', provider, C.getProviderAppointment);
router.patch('/provider-update-status/:id', provider, validateRequest(V.providerStatus), C.providerUpdateStatus);

// admin
router.get('/all-appointments', admin, C.getAllAppointments);
router.get('/admin/:id', admin, C.getAppointmentById);
router.patch('/update-status/:id', admin, validateRequest(V.updateStatusAppointment), C.updateStatusAppointment);
router.delete('/delete-appointment/:id', admin, C.deleteAppointment);

export const appointmentRoutes = router;
