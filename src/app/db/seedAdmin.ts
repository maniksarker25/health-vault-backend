/* eslint-disable no-console */
import Admin from '../modules/admin/admin.model';
import { User } from '../modules/user/user.model';
import config from '../config';
import { USER_ROLE } from '../modules/user/user.const';

/** creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD when none exists */
const seedAdmin = async () => {
  try {
    const exists = await User.exists({ role: USER_ROLE.ADMIN });
    if (exists) return;
    const user = await User.create({
      fullName: 'Health Vault Admin',
      email: config.admin_email,
      phone: config.admin_phone,
      password: config.admin_password,
      role: USER_ROLE.ADMIN,
      isVerifyEmailOTPVerified: true,
      privacyConsentAt: new Date(),
    });
    const admin = await Admin.create({ user: user._id, fullName: user.fullName });
    await User.updateOne({ _id: user._id }, { profileId: String(admin._id) });
    console.log(`Admin account created: ${config.admin_email}`);
  } catch (error) {
    console.error('Admin seed failed:', (error as Error).message);
  }
};

export default seedAdmin;
