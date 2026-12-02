/* eslint-disable no-console */
/**
 * Idempotent data upgrades for records created before the current schema.
 * Safe to run on every start: each step only touches documents that need it.
 */
import mongoose from 'mongoose';

const backfillUserField = async (collection: string) => {
  const db = mongoose.connection.db!;
  const rows = await db
    .collection(collection)
    .aggregate([
      { $match: { user: { $exists: false }, normalUserId: { $exists: true } } },
      { $lookup: { from: 'normalusers', localField: 'normalUserId', foreignField: '_id', as: 'p', pipeline: [{ $project: { user: 1 } }] } },
      { $project: { user: { $first: '$p.user' } } },
      { $match: { user: { $ne: null } } },
    ])
    .toArray();
  if (rows.length) {
    await db.collection(collection).bulkWrite(rows.map((r) => ({ updateOne: { filter: { _id: r._id }, update: { $set: { user: r.user } } } })));
  }
  return rows.length;
};

const runMigrations = async () => {
  try {
    const db = mongoose.connection.db!;
    const results = await Promise.all([
      // providers created before the approval workflow
      db.collection('providers').updateMany({ approvalStatus: { $exists: false } }, [
        { $set: { approvalStatus: { $cond: [{ $eq: ['$isVerified', true] }, 'APPROVED', 'PENDING'] } } },
      ]),
      // appointments created before the double-booking flag
      db.collection('appointments').updateMany({ isActive: { $exists: false } }, [
        { $set: { isActive: { $in: ['$status', ['PENDING', 'CONFIRMED']] } } },
      ]),
      // normal users without a membership id (needed for the health card)
      db.collection('normalusers').updateMany({ membershipId: { $in: [null, ''] } }, [
        { $set: { membershipId: { $concat: ['HV-', { $toUpper: { $substrCP: [{ $toString: '$_id' }, 16, 8] } }] } } },
      ]),
      // emails are unique + case-insensitive now
      db.collection('users').updateMany({ email: { $regex: '[A-Z]' } }, [{ $set: { email: { $toLower: '$email' } } }]),
    ]);
    const reminders = await backfillUserField('reminders');
    const insurances = await backfillUserField('insurances');
    const changed = results.reduce((s, r) => s + r.modifiedCount, 0) + reminders + insurances;
    if (changed) console.log(`Data migration: ${changed} legacy record(s) upgraded`);
  } catch (error) {
    console.error('Data migration failed:', (error as Error).message);
  }
};

export default runMigrations;
