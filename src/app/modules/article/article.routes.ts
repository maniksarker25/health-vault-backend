import express from 'express';
import { uploadFile } from '../../utils/fileUploader';
import ArticleController from './article.controller';
import validateRequest from '../../middlewares/validateRequest';
import ArticleValidations from './article.validation';
import auth from '../../middlewares/auth';
import { USER_ROLE } from '../user/user.const';

const router = express.Router();
router.post(
  '/',
  auth(USER_ROLE.ADMIN),
  uploadFile(),
  validateRequest(ArticleValidations.createArticleValidationSchema),
  ArticleController.createArticle,
);

router.get('/', ArticleController.getAllArticles);
router.get('/:id', ArticleController.getSingleArticle);

router.patch(
  '/:id',
  auth(USER_ROLE.ADMIN),
  uploadFile(),
  validateRequest(ArticleValidations.updateArticleValidationSchema),

  ArticleController.updateArticle,
);

router.delete('/:id', auth(USER_ROLE.ADMIN), ArticleController.deleteArticle);
export const articleRoutes = router;
