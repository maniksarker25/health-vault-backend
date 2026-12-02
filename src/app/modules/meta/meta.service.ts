import { Model } from 'mongoose';
import Appointment from '../appointment/appointment.model';
import NormalUser from '../normalUser/normalUser.model';
import Provider from '../provider/provider.model';
import MedicalDocument from '../medicalDocument/medicalDocument.model';
import SosAlert from '../sos/sos.model';
import { SupportConversation } from '../support/support.model';
import config from '../../config';
import { atTime } from '../../utils/time';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** dashboard cards – each count is a single indexed query, all in parallel */
const getDashboardMetaData = async () => {
  const [totalNormalUser, providers, appointments, pendingDocuments, activeSos, unreadSupport] = await Promise.all([
    NormalUser.estimatedDocumentCount(),
    Provider.aggregate([{ $group: { _id: '$approvalStatus', count: { $sum: 1 } } }]),
    Appointment.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    MedicalDocument.countDocuments({ status: 'PENDING' }),
    SosAlert.countDocuments({ status: 'ACTIVE' }),
    SupportConversation.countDocuments({ unreadByAdmin: { $gt: 0 } }),
  ]);
  const toMap = (rows: { _id: string; count: number }[]) => Object.fromEntries(rows.map((r) => [r._id, r.count]));
  const p = toMap(providers);
  const a = toMap(appointments);
  return {
    totalNormalUser,
    totalProvider: Object.values(p).reduce((s, n) => s + n, 0),
    pendingProviders: p.PENDING ?? 0,
    approvedProviders: p.APPROVED ?? 0,
    activeAppointment: (a.PENDING ?? 0) + (a.CONFIRMED ?? 0),
    appointmentsByStatus: {
      PENDING: a.PENDING ?? 0,
      CONFIRMED: a.CONFIRMED ?? 0,
      COMPLETED: a.COMPLETED ?? 0,
      CANCELLED: a.CANCELLED ?? 0,
    },
    pendingDocuments,
    activeSos,
    unreadSupport,
  };
};

/** monthly counts for one year + the years that have data, in one query */
const monthlyChart = async (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: Model<any>,
  year: number,
  field = 'createdAt',
  valueKey = 'totalUser',
) => {
  const start = atTime(`${year}-01-01`, '00:00');
  const end = atTime(`${year + 1}-01-01`, '00:00');
  const fieldRef = '$' + field;
  const [res] = await model.aggregate([
    {
      $facet: {
        months: [
          { $match: { [field]: { $gte: start, $lt: end } } },
          { $group: { _id: { $month: { date: fieldRef, timezone: config.timezone } }, count: { $sum: 1 } } },
        ],
        years: [{ $group: { _id: { $year: { date: fieldRef, timezone: config.timezone } } } }, { $sort: { _id: 1 } }],
      },
    },
  ]);
  const byMonth = new Map<number, number>(res.months.map((m: { _id: number; count: number }) => [m._id, m.count]));
  return {
    chartData: MONTHS.map((month, i) => ({ month, [valueKey]: byMonth.get(i + 1) ?? 0 })),
    yearsDropdown: res.years.map((y: { _id: number }) => y._id).filter(Boolean),
  };
};

const getNormalUserChartData = (year: number) => monthlyChart(NormalUser, year);
const getProviderChartData = (year: number) => monthlyChart(Provider, year);
const getAppointmentChartData = (year: number) =>
  monthlyChart(Appointment, year, 'appointmentDateTime', 'totalAppointment');

export default { getDashboardMetaData, getNormalUserChartData, getProviderChartData, getAppointmentChartData };
