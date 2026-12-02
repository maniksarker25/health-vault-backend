/**
 * GDPR helpers
 *  - exportUserData: right of access / data portability (Art. 15, 20)
 *  - eraseUser:      right to erasure (Art. 17) – deletes every record and file
 */
import { StatusCodes } from 'http-status-codes';
import AppError from '../../errors/AppError';
import { User } from './user.model';
import { USER_PRIVATE_FIELDS, USER_ROLE } from './user.const';
import NormalUser from '../normalUser/normalUser.model';
import Provider from '../provider/provider.model';
import Admin from '../admin/admin.model';
import Appointment from '../appointment/appointment.model';
import Reminder, { MedicationIntake } from '../reminder/reminder.model';
import HealthLog from '../healthLog/healthLog.model';
import Insurance from '../insurance/insurance.model';
import MedicalDocument from '../medicalDocument/medicalDocument.model';
import Favorite from '../favorite/favorite.model';
import SosAlert from '../sos/sos.model';
import { SupportConversation, SupportMessage } from '../support/support.model';
import Notification from '../notification/notification.model';
import AvailabilityDay from '../availabilityDay/availabilityDay.model';
import AvailabilitySlot from '../availabilitySlot/availabilitySlot.model';
import Service from '../service/service.model';
import unlinkFile, { removeUserPrivateDir } from '../../utils/unLinkFile';
import { toObjectId } from '../../utils/objectId';

const exportUserData = async (userId: string) => {
  const uid = toObjectId(userId);
  const account = await User.findById(uid).select(USER_PRIVATE_FIELDS).lean();
  if (!account) throw new AppError(StatusCodes.NOT_FOUND, 'User not found');

  const conversation = await SupportConversation.findOne({ user: uid }).lean();
  const common = {
    exportedAt: new Date(),
    account,
    notifications: await Notification.find({ user: uid }).select('-__v').lean(),
    supportMessages: conversation ? await SupportMessage.find({ conversation: conversation._id }).select('-__v').lean() : [],
  };

  if (account.role === USER_ROLE.NORMALUSER) {
    const profile = await NormalUser.findOne({ user: uid }).lean();
    const pid = profile?._id;
    const [appointments, reminders, intakes, healthLogs, insurances, documents, favorites, sosAlerts] = await Promise.all([
      Appointment.find({ normalUserId: pid }).lean(),
      Reminder.find({ normalUserId: pid }).lean(),
      MedicationIntake.find({ normalUserId: pid }).lean(),
      HealthLog.find({ normalUserId: pid }).lean(),
      Insurance.find({ normalUserId: pid }).select('-expiryRemindersSent').lean(),
      MedicalDocument.find({ normalUserId: pid }).select('-shareToken').lean(),
      Favorite.find({ normalUserId: pid }).lean(),
      SosAlert.find({ normalUserId: pid }).lean(),
    ]);
    return { ...common, profile, appointments, reminders, medicationIntakes: intakes, healthLogs, insurances, documents, favorites, sosAlerts };
  }
  if (account.role === USER_ROLE.PROVIDER) {
    const profile = await Provider.findOne({ user: uid }).lean();
    const [appointments, services, availability] = await Promise.all([
      Appointment.find({ providerId: profile?._id }).lean(),
      Service.find({ providerId: profile?._id }).lean(),
      AvailabilityDay.find({ providerId: profile?._id }).lean(),
    ]);
    return { ...common, profile, appointments, services, availability };
  }
  return { ...common, profile: await Admin.findOne({ user: uid }).lean() };
};

/** permanently deletes a user, the role profile, every related record and all files */
const eraseUser = async (userId: string) => {
  const uid = toObjectId(userId);
  const user = await User.findById(uid).select('role').lean();
  if (!user) throw new AppError(StatusCodes.NOT_FOUND, 'User not found');

  const conversation = await SupportConversation.findOneAndDelete({ user: uid }).lean();
  const shared = [
    Notification.deleteMany({ user: uid }),
    conversation ? SupportMessage.deleteMany({ conversation: conversation._id }) : null,
  ];

  if (user.role === USER_ROLE.NORMALUSER) {
    const profile = await NormalUser.findOneAndDelete({ user: uid }).lean();
    const pid = profile?._id;
    if (pid) {
      await Promise.all([
        ...shared,
        Appointment.deleteMany({ normalUserId: pid }),
        Reminder.deleteMany({ normalUserId: pid }),
        MedicationIntake.deleteMany({ normalUserId: pid }),
        HealthLog.deleteMany({ normalUserId: pid }),
        Insurance.deleteMany({ normalUserId: pid }),
        MedicalDocument.deleteMany({ normalUserId: pid }),
        Favorite.deleteMany({ normalUserId: pid }),
        SosAlert.deleteMany({ normalUserId: pid }),
      ]);
    }
    unlinkFile(profile?.profile_image);
  } else if (user.role === USER_ROLE.PROVIDER) {
    const profile = await Provider.findOneAndDelete({ user: uid }).lean();
    const pid = profile?._id;
    if (pid) {
      const days = await AvailabilityDay.find({ providerId: pid }).select('_id').lean();
      await Promise.all([
        ...shared,
        AvailabilitySlot.deleteMany({ availabilityDayId: { $in: days.map((d) => d._id) } }),
        AvailabilityDay.deleteMany({ providerId: pid }),
        Favorite.deleteMany({ providerId: pid }),
        Service.updateMany({ providerId: pid }, { $set: { isDeleted: true }, $unset: { providerId: 1 } }),
        // keep patients' appointment history but free future slots
        Appointment.updateMany(
          { providerId: pid, isActive: true },
          { $set: { status: 'CANCELLED', isActive: false, cancelledBy: 'ADMIN', cancellationReason: 'Provider account removed' } },
        ),
      ]);
    }
    unlinkFile(profile?.profile_image);
  } else {
    const profile = await Admin.findOneAndDelete({ user: uid }).lean();
    await Promise.all(shared);
    unlinkFile(profile?.profile_image);
  }

  await Promise.all([User.deleteOne({ _id: uid }), removeUserPrivateDir(userId)]);
};

export default { exportUserData, eraseUser };
