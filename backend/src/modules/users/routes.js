// UC12 - Tài khoản cá nhân (cần đăng nhập).
import express from 'express';
import { handle } from '../../core/response.js';
import { requireAuth } from '../../core/middleware/auth.js';
import { imageUpload, saveImage } from '../../core/upload.js';
import * as users from './service.js';

const router = express.Router();

router.get('/user', requireAuth, handle((req) => users.getMe(req.user)));
router.put('/user', requireAuth, imageUpload, handle((req) => users.updateProfile(req.user, req.body ?? {}, saveImage(req.file))));
router.delete('/user', requireAuth, handle((req) => users.deleteAccount(req.user)));
router.post('/user/change-password', requireAuth, handle((req) => users.changePassword(req.user, req.body ?? {})));

export default router;
