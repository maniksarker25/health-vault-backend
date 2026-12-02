import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { filesOf } from '../../utils/fileUploader';
import S from './medicalDocument.service';
import { streamS3Object } from '../../helper/s3Client';

const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });
const owner = (req: { user: { id: string; profileId?: string } }) => ({
  userId: req.user.id,
  profileId: String(req.user.profileId),
});

export default {
  upload: catchAsync(async (req, res) => {
    const result = await S.uploadDocuments(owner(req), filesOf(req, 'document'), req.body ?? {});
    sendResponse(res, { statusCode: StatusCodes.CREATED, success: true, message: 'Document uploaded', data: result });
  }),
  getMine: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Documents retrieved'), data: await S.getMyDocuments(owner(req).profileId, req.query) });
  }),
  getMyTags: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Tags retrieved'), data: await S.getMyTags(owner(req).profileId) });
  }),
  getOne: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Document retrieved'), data: await S.getMyDocument(owner(req).profileId, req.params.id) });
  }),
  update: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Document updated'), data: await S.updateDocument(owner(req).profileId, req.params.id, req.body) });
  }),
  remove: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Document deleted'), data: await S.deleteDocument(owner(req).profileId, req.params.id) });
  }),
  share: catchAsync(async (req, res) => {
    const result = await S.shareDocument(owner(req).profileId, req.params.id, req.body.expiresInHours);
    sendResponse(res, { ...ok('Share link created'), data: result });
  }),
  revokeShare: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Share link revoked'), data: await S.revokeShare(owner(req).profileId, req.params.id) });
  }),
  openShared: catchAsync(async (req, res) => {
    const { key } = await S.getSharedFile(req.params.token);
    res.setHeader('X-Robots-Tag', 'noindex');
    await streamS3Object(key, res, 'private, no-store');
  }),
  adminList: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Documents retrieved'), data: await S.adminGetDocuments(req.query) });
  }),
  adminModerate: catchAsync(async (req, res) => {
    const result = await S.adminModerate(req.params.id, req.body.status, req.body.moderationNote);
    sendResponse(res, { ...ok(`Document ${req.body.status.toLowerCase()}`), data: result });
  }),
  adminDelete: catchAsync(async (req, res) => {
    sendResponse(res, { ...ok('Document deleted'), data: await S.adminDelete(req.params.id) });
  }),
};
