import crypto from 'crypto';
import { StatusCodes } from 'http-status-codes';
import AppError from '../../errors/AppError';
import MedicalDocument, { IMedicalDocument } from './medicalDocument.model';
import { toObjectId } from '../../utils/objectId';
import { getPagination, facetPage, readFacet, searchRegex } from '../../utils/pagination';
import unlinkFile from '../../utils/unLinkFile';
import { toStoredPath } from '../../utils/fileUploader';
import { notifyUsers } from '../notification/notification.dispatch';
import config from '../../config';

type TOwner = { userId: string; profileId: string };
type TMeta = Partial<Pick<IMedicalDocument, 'title' | 'category' | 'tags' | 'forWhom' | 'familyMemberName' | 'documentDate'>>;

const SAFE_PROJECTION = { shareToken: 0, __v: 0 };

/** upload 1..5 files at once; each file becomes its own document (1 insertMany) */
const uploadDocuments = async (owner: TOwner, files: Express.Multer.File[], meta: TMeta) => {
  if (!files.length) throw new AppError(StatusCodes.BAD_REQUEST, 'Attach at least one file in field "document"');
  if (meta.forWhom === 'FAMILY' && !meta.familyMemberName) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'familyMemberName is required for FAMILY documents');
  }
  const docs = files.map((f, i) => ({
    ...meta,
    title: meta.title ? (files.length > 1 ? `${meta.title} (${i + 1})` : meta.title) : f.originalname.slice(0, 150),
    normalUserId: toObjectId(owner.profileId),
    user: toObjectId(owner.userId),
    file: toStoredPath(f),
    fileType: f.mimetype,
    fileSize: f.size,
    status: 'PENDING' as const,
  }));
  const inserted = await MedicalDocument.insertMany(docs);
  return inserted.map((d) => {
    const o = d.toObject();
    delete o.shareToken;
    return o;
  });
};

const getMyDocuments = async (profileId: string, query: Record<string, unknown>) => {
  const p = getPagination(query, 20);
  const match: Record<string, unknown> = { normalUserId: toObjectId(profileId) };
  if (query.forWhom === 'SELF' || query.forWhom === 'FAMILY') match.forWhom = query.forWhom;
  if (typeof query.category === 'string') match.category = query.category;
  if (typeof query.status === 'string') match.status = query.status;
  if (typeof query.tag === 'string') match.tags = query.tag.toLowerCase();
  const rx = searchRegex(query.searchTerm ?? query.search);
  if (rx) match.$or = [{ title: rx }, { tags: rx }, { familyMemberName: rx }];

  const agg = await MedicalDocument.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    {
      $set: {
        isShared: { $and: [{ $ifNull: ['$shareToken', false] }, { $gt: ['$shareExpiresAt', '$$NOW'] }] },
      },
    },
    { $project: SAFE_PROJECTION },
    facetPage(p),
  ]);
  return readFacet(agg, p);
};

/** all tags used by the user, with counts (for tag filter chips) */
const getMyTags = async (profileId: string) =>
  MedicalDocument.aggregate([
    { $match: { normalUserId: toObjectId(profileId) } },
    { $unwind: '$tags' },
    { $group: { _id: '$tags', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $project: { _id: 0, tag: '$_id', count: 1 } },
  ]);

const getMyDocument = async (profileId: string, id: string) => {
  const doc = await MedicalDocument.findOne({ _id: toObjectId(id), normalUserId: toObjectId(profileId) })
    .select(SAFE_PROJECTION)
    .lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'Document not found');
  return doc;
};

const updateDocument = async (profileId: string, id: string, payload: TMeta) => {
  const doc = await MedicalDocument.findOneAndUpdate(
    { _id: toObjectId(id), normalUserId: toObjectId(profileId) },
    { $set: payload },
    { new: true, runValidators: true, projection: SAFE_PROJECTION },
  ).lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'Document not found');
  return doc;
};

const deleteDocument = async (profileId: string, id: string) => {
  const doc = await MedicalDocument.findOneAndDelete({
    _id: toObjectId(id),
    normalUserId: toObjectId(profileId),
  }).lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'Document not found');
  unlinkFile(doc.file);
  return { _id: doc._id };
};

/* ---------------- sharing ---------------- */

const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

/** creates a time limited public link (e.g. to show a document to a doctor) */
const shareDocument = async (profileId: string, id: string, expiresInHours: number) => {
  const token = crypto.randomBytes(24).toString('base64url');
  const shareExpiresAt = new Date(Date.now() + expiresInHours * 3600 * 1000);
  const doc = await MedicalDocument.findOneAndUpdate(
    { _id: toObjectId(id), normalUserId: toObjectId(profileId) },
    { $set: { shareToken: hashToken(token), shareExpiresAt } },
    { new: true },
  )
    .select('_id title')
    .lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'Document not found');
  return {
    documentId: doc._id,
    title: doc.title,
    shareUrl: `${config.server_url}/api/v1/medicalDocument/shared/${token}`,
    expiresAt: shareExpiresAt,
  };
};

const revokeShare = async (profileId: string, id: string) => {
  const doc = await MedicalDocument.findOneAndUpdate(
    { _id: toObjectId(id), normalUserId: toObjectId(profileId) },
    { $unset: { shareToken: 1, shareExpiresAt: 1 } },
  ).lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'Document not found');
  return { _id: doc._id, isShared: false };
};

/** resolves a share token to the S3 key of the file (public endpoint) */
const getSharedFile = async (token: string) => {
  const doc = await MedicalDocument.findOne({
    shareToken: hashToken(token),
    shareExpiresAt: { $gt: new Date() },
  })
    .select('file fileType title')
    .lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'This link is invalid or has expired');
  return { key: doc.file, fileType: doc.fileType, title: doc.title };
};

/* ---------------- admin moderation ---------------- */

const adminGetDocuments = async (query: Record<string, unknown>) => {
  const p = getPagination(query, 20);
  const match: Record<string, unknown> = {};
  if (typeof query.status === 'string') match.status = query.status;
  if (typeof query.category === 'string') match.category = query.category;
  if (typeof query.normalUserId === 'string') match.normalUserId = toObjectId(query.normalUserId);
  const rx = searchRegex(query.searchTerm ?? query.search);

  const agg = await MedicalDocument.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: 'normalusers',
        localField: 'normalUserId',
        foreignField: '_id',
        as: 'normalUser',
        pipeline: [{ $project: { fullName: 1, profile_image: 1, membershipId: 1 } }],
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: 'user',
        foreignField: '_id',
        as: 'account',
        pipeline: [{ $project: { email: 1, phone: 1 } }],
      },
    },
    { $set: { normalUser: { $first: '$normalUser' }, account: { $first: '$account' } } },
    ...(rx ? [{ $match: { $or: [{ title: rx }, { tags: rx }, { 'normalUser.fullName': rx }, { 'account.email': rx }] } }] : []),
    { $project: SAFE_PROJECTION },
    facetPage(p),
  ]);
  return readFacet(agg, p);
};

const adminModerate = async (id: string, status: 'APPROVED' | 'REJECTED', note?: string) => {
  const doc = await MedicalDocument.findByIdAndUpdate(
    toObjectId(id),
    { $set: { status, moderationNote: note } },
    { new: true, projection: SAFE_PROJECTION },
  ).lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'Document not found');
  await notifyUsers([doc.user], {
    type: 'DOCUMENT',
    template: status === 'APPROVED' ? 'DOCUMENT_APPROVED' : 'DOCUMENT_REJECTED',
    params: { title: doc.title, reason: note },
    data: { documentId: String(doc._id) },
    preference: 'general',
  });
  return doc;
};

const adminDelete = async (id: string) => {
  const doc = await MedicalDocument.findByIdAndDelete(toObjectId(id)).lean();
  if (!doc) throw new AppError(StatusCodes.NOT_FOUND, 'Document not found');
  unlinkFile(doc.file);
  await notifyUsers([doc.user], {
    type: 'DOCUMENT',
    template: 'DOCUMENT_REMOVED',
    params: { title: doc.title },
    preference: 'general',
  });
  return { _id: doc._id };
};


const MedicalDocumentServices = {
  uploadDocuments,
  getMyDocuments,
  getMyTags,
  getMyDocument,
  updateDocument,
  deleteDocument,
  shareDocument,
  revokeShare,
  getSharedFile,
  adminGetDocuments,
  adminModerate,
  adminDelete,
};
export default MedicalDocumentServices;
