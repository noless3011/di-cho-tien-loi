// UC01 - Xác thực (không cần token).
import express from 'express';
import { config } from '../../core/config.js';
import { handle } from '../../core/response.js';
import { rateLimit } from '../../core/rateLimit.js';
import * as auth from './service.js';

const router = express.Router();
const limited = rateLimit({ max: config.rateLimit.authMax });
const body = (req) => req.body ?? {};

router.post('/user', limited, handle((req) => auth.register(body(req))));
router.post('/user/login', limited, handle((req) => auth.login(body(req))));
router.post('/user/logout', handle((req) => auth.logout(body(req))));
router.post('/user/refresh-token', handle((req) => auth.refreshToken(body(req))));
router.post('/user/send-verification-code', limited, handle((req) => auth.sendVerificationCode(body(req))));
router.post('/user/verify-email', limited, handle((req) => auth.verifyEmail(body(req))));

// Quên mật khẩu (API mở rộng)
router.post('/user/send-password-reset-code', limited, handle((req) => auth.sendPasswordResetCode(body(req))));
router.post('/user/verify-password-reset-code', limited, handle((req) => auth.verifyPasswordResetCode(body(req))));
router.post('/user/reset-password', limited, handle((req) => auth.resetPassword(body(req))));

export default router;
