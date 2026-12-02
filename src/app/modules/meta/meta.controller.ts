import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import MetaService from './meta.service';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });
const yearOf = (q: unknown) => {
  const y = Number(q);
  return Number.isInteger(y) && y > 2000 && y < 3000 ? y : new Date().getFullYear();
};

export default {
  getDashboardMetaData: catchAsync(async (_req, res) => {
    sendResponse(res, { ...ok('Dashboard data'), data: await MetaService.getDashboardMetaData() });
  }),
  getNormalUserChartData: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('User chart data'), data: await MetaService.getNormalUserChartData(yearOf(req.query.year)) });
  }),
  getProviderChartData: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Provider chart data'), data: await MetaService.getProviderChartData(yearOf(req.query.year)) });
  }),
  getAppointmentChartData: catchAsync(async (req, res) => {
    sendResponse(res, {
      ...ok('Appointment chart data'),
      data: await MetaService.getAppointmentChartData(yearOf(req.query.year)),
    });
  }),
};
