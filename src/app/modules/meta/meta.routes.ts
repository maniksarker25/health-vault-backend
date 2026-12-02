import express from 'express';
import auth from '../../middlewares/auth';
import MetaController from './meta.controller';
import { USER_ROLE } from '../user/user.const';

const router = express.Router();
const admin = auth(USER_ROLE.ADMIN);

router.get('/meta-data', admin, MetaController.getDashboardMetaData);
router.get('/normalUser-chart-data', admin, MetaController.getNormalUserChartData);
router.get('/provider-chart-data', admin, MetaController.getProviderChartData);
router.get('/appointment-chart-data', admin, MetaController.getAppointmentChartData);

export const metaRoutes = router;
