import express from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { USER_ROLE } from '../user/user.const';
import { uploadFile } from '../../utils/fileUploader';
import V from './medicalDocument.validation';
import C from './medicalDocument.controller';

const router = express.Router();
const patient = auth(USER_ROLE.NORMALUSER);
const admin = auth(USER_ROLE.ADMIN);

// public: time-limited share link
router.get('/shared/:token', C.openShared);

// admin moderation
router.get('/admin', admin, C.adminList);
router.patch('/admin/:id/status', admin, validateRequest(V.moderate), C.adminModerate);
router.delete('/admin/:id', admin, C.adminDelete);

// patient vault (multipart: files in "document", metadata in "data")
router.post('/', patient, uploadFile(), validateRequest(V.upload), C.upload);
router.get('/my', patient, C.getMine);
router.get('/my/tags', patient, C.getMyTags);
router.get('/my/:id', patient, C.getOne);
router.patch('/:id', patient, validateRequest(V.update), C.update);
router.delete('/:id', patient, C.remove);
router.post('/:id/share', patient, validateRequest(V.share), C.share);
router.delete('/:id/share', patient, C.revokeShare);

export const medicalDocumentRoutes = router;
