// REST Controller: ánh xạ HTTP -> Service. Hỗ trợ cả JSON và x-www-form-urlencoded (theo đặc tả API),
// multipart cho ảnh. Phản hồi luôn có dạng { code, message, data }.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { config } from './config.js';
import { ApiError, fail, loadActor } from './lib/core.js';
import * as account from './services/account.js';
import * as catalog from './services/catalog.js';
import * as pantry from './services/pantry.js';
import * as shopping from './services/shopping.js';
import * as meal from './services/meal.js';
import * as insight from './services/insight.js';
import * as agent from './ai/agent.js';
import * as aiService from './ai/service.js';
import * as guard from './ai/guard.js';
import * as suggestions from './ai/suggestions.js';

const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    // Một số client gửi application/octet-stream: đoán theo đuôi tệp.
    if (file.mimetype === 'application/octet-stream') {
      const ext = path.extname(file.originalname || '').toLowerCase();
      file.mimetype = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }[ext] ?? file.mimetype;
    }
    if (IMAGE_EXT[file.mimetype]) cb(null, true);
    else cb(new ApiError(400, '00158', 'Đăng tải ảnh thất bại: chỉ nhận ảnh jpg, png, webp, gif'));
  },
});
const image = (req, res, next) =>
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof ApiError) return next(err);
    next(new ApiError(400, err.code === 'LIMIT_FILE_SIZE' ? '00415' : '00158', err.code === 'LIMIT_FILE_SIZE' ? 'Ảnh tối đa 5MB' : 'Đăng tải ảnh thất bại'));
  });

/** Lưu ảnh vào data/uploads, trả về đường dẫn "/uploads/<tên>". */
export function saveFile(file) {
  if (!file?.buffer?.length) return null;
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const name = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${IMAGE_EXT[file.mimetype] ?? '.jpg'}`;
  fs.writeFileSync(path.join(config.uploadDir, name), file.buffer);
  return `/uploads/${name}`;
}

/** Xác thực Bearer token và nạp người dùng (kèm nhóm, vai trò) vào req.actor. */
async function auth(req, _res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const userId = account.verifyAccessToken(token);
  const actor = await loadActor(userId);
  if (!actor) fail(401, '00012', 'Token không hợp lệ. Token có thể đã hết hạn.');
  if (!actor.is_active) fail(403, '00043', 'Tài khoản của bạn đã bị khóa, vui lòng liên hệ quản trị viên.');
  req.actor = actor;
  next();
}

const send = (res, r) => res.status(r.status || 200).json({ code: r.code, message: r.message, data: r.data ?? null });
/** Bọc handler: (req) => Promise<{code,message,data,status}> */
const h = (fn) => async (req, res) => send(res, await fn(req));
const body = (req) => req.body ?? {};

export function buildRouter() {
  const r = express.Router();

  // ======================= User / Auth (không cần token) =======================
  r.post('/user/login', h((q) => account.login(body(q))));
  r.post('/user/refresh-token', h((q) => account.refreshToken(body(q))));
  r.post('/user/logout', h((q) => account.logout(body(q))));
  r.post('/user/send-verification-code', h((q) => account.sendVerificationCode(body(q))));
  r.post('/user/verify-email', h((q) => account.verifyEmail(body(q))));
  r.post('/user/send-password-reset-code', h((q) => account.sendPasswordResetCode(body(q))));
  r.post('/user/verify-password-reset-code', h((q) => account.verifyPasswordResetCode(body(q))));
  r.post('/user/reset-password', h((q) => account.resetPassword(body(q))));
  r.post('/user', h((q) => account.register(body(q))));

  // Từ đây trở xuống cần Bearer token.
  r.use(auth);

  // ======================= Tài khoản & nhóm =======================
  r.get('/user', h((q) => account.getMe(q.actor)));
  r.put('/user', image, h((q) => account.updateProfile(q.actor, body(q), saveFile(q.file))));
  r.delete('/user', h((q) => account.deleteAccount(q.actor)));
  r.post('/user/change-password', h((q) => account.changePassword(q.actor, body(q))));

  r.get('/user/group', h((q) => account.getGroup(q.actor)));
  r.post('/user/group', h((q) => account.createGroup(q.actor, body(q))));
  r.put('/user/group', h((q) => account.renameGroup(q.actor, body(q))));
  r.delete('/user/group', h((q) => account.removeMember(q.actor, body(q))));
  r.post('/user/group/add', h((q) => account.addMember(q.actor, body(q))));
  r.get('/user/group/invite', h((q) => account.myInvites(q.actor)));
  r.post('/user/group/invite/accept', h((q) => account.acceptInvite(q.actor, body(q))));
  r.post('/user/group/invite/decline', h((q) => account.declineInvite(q.actor, body(q))));
  r.delete('/user/group/invite', h((q) => account.cancelInvite(q.actor, body(q))));
  r.put('/user/group/leader', h((q) => account.transferLeader(q.actor, body(q))));
  r.post('/user/group/leave', h((q) => account.leaveGroup(q.actor)));

  // ======================= Quản trị hệ thống =======================
  const admin = (q) => insight.requireSystemAdmin(q.actor);
  for (const kind of ['category', 'unit']) {
    r.get(`/admin/${kind}`, h(async (q) => (admin(q), catalog.listCatalog(kind))));
    r.post(`/admin/${kind}`, h(async (q) => (admin(q), catalog.createCatalog(q.actor, kind, body(q)))));
    r.put(`/admin/${kind}`, h(async (q) => (admin(q), catalog.renameCatalog(q.actor, kind, body(q)))));
    r.delete(`/admin/${kind}`, h(async (q) => (admin(q), catalog.deleteCatalog(q.actor, kind, body(q)))));
  }
  r.get('/admin/logs', h((q) => insight.adminLogs(q.actor, q.query)));
  r.get('/admin/users', h((q) => insight.adminListUsers(q.actor, q.query)));
  r.put('/admin/users', h((q) => insight.adminUpdateUser(q.actor, body(q))));
  r.get('/admin/ai/logs', h((q) => aiService.adminAiLogs(q.actor, q.query)));

  // ======================= Thực phẩm =======================
  r.get('/food/category', h(() => catalog.listCatalog('category')));
  r.get('/food/unit', h(() => catalog.listCatalog('unit')));
  r.get('/food', h((q) => catalog.listFoods(q.actor, q.query)));
  r.post('/food', image, h((q) => catalog.createFood(q.actor, body(q), saveFile(q.file))));
  r.put('/food', image, h((q) => catalog.updateFood(q.actor, body(q), saveFile(q.file))));
  r.delete('/food', h((q) => catalog.deleteFood(q.actor, body(q))));

  // ======================= Tủ lạnh =======================
  r.get('/fridge', h((q) => pantry.listFridge(q.actor, q.query)));
  r.post('/fridge', h((q) => pantry.createFridgeItem(q.actor, body(q))));
  r.put('/fridge', h((q) => pantry.updateFridgeItem(q.actor, body(q))));
  r.delete('/fridge', h((q) => pantry.deleteFridgeItem(q.actor, body(q))));
  r.post('/fridge/consume', h((q) => pantry.consume(q.actor, body(q))));
  r.post('/fridge/from-purchase', h((q) => pantry.addFromPurchase(q.actor, body(q), q.get('idempotency-key'))));
  r.get('/fridge/item/:id', h((q) => pantry.getFridgeItem(q.actor, q.params.id)));
  r.get('/fridge/:foodName', h((q) => pantry.getFridgeByFoodName(q.actor, q.params.foodName)));

  // ======================= Đi chợ =======================
  // Ứng dụng dùng /shopping/item (itemId, items[]); đặc tả báo cáo dùng /shopping/task (taskId, tasks[]). Cả hai đều được hỗ trợ.
  for (const p of ['/shopping/item', '/shopping/task']) {
    r.get(p, h((q) => shopping.listLists(q.actor, q.query)));
    r.post(p, h((q) => shopping.addTasks(q.actor, body(q))));
    r.put(p, h((q) => shopping.updateTask(q.actor, body(q))));
    r.delete(p, h((q) => shopping.deleteTask(q.actor, body(q))));
  }
  r.post('/shopping/purchase', h((q) => shopping.purchase(q.actor, body(q), q.get('idempotency-key'))));
  r.get('/shopping', h((q) => shopping.listLists(q.actor, q.query)));
  r.post('/shopping', h((q) => shopping.createList(q.actor, body(q))));
  r.put('/shopping', h((q) => shopping.updateList(q.actor, body(q))));
  r.delete('/shopping', h((q) => shopping.deleteList(q.actor, body(q))));
  r.get('/shopping/:id', h((q) => shopping.getList(q.actor, q.params.id)));

  // ======================= Bữa ăn & công thức =======================
  r.get('/meal', h((q) => meal.listMeals(q.actor, q.query)));
  r.post('/meal', h((q) => meal.createMeal(q.actor, body(q))));
  r.put('/meal', h((q) => meal.updateMeal(q.actor, body(q))));
  r.delete('/meal', h((q) => meal.deleteMeal(q.actor, body(q))));
  r.get('/meal/ingredients', h((q) => meal.mealIngredients(q.actor, q.query)));
  r.post('/meal/missing-to-shopping', h((q) => meal.missingToShopping(q.actor, body(q))));

  r.get('/recipe', h((q) => meal.listRecipes(q.actor, q.query)));
  r.get('/recipe/suggest', h((q) => meal.suggestRecipes(q.actor, q.query)));
  r.get('/recipe/:id', h((q) => meal.getRecipe(q.actor, q.params.id)));
  r.post('/recipe', h((q) => meal.createRecipe(q.actor, body(q))));
  r.put('/recipe', h((q) => meal.updateRecipe(q.actor, body(q))));
  r.delete('/recipe', h((q) => meal.deleteRecipe(q.actor, body(q))));

  // ======================= Thông báo & thống kê =======================
  r.get('/notification', h((q) => insight.listNotifications(q.actor, q.query)));
  r.put('/notification/read', h((q) => insight.markRead(q.actor, body(q))));
  r.post('/notification/device', h((q) => insight.registerDeviceToken(q.actor, body(q))));
  r.delete('/notification/device', h((q) => insight.removeDeviceToken(q.actor, body(q))));
  r.get('/stats', h((q) => insight.stats(q.actor, q.query)));
  r.get('/stats/events', h((q) => insight.stockEvents(q.actor, q.query)));

  // ======================= Trợ lý AI =======================
  r.post('/ai/conversation', h((q) => aiService.createConversation(q.actor, body(q))));
  r.get('/ai/conversation', h((q) => aiService.listConversations(q.actor, q.query)));
  r.put('/ai/conversation', h((q) => aiService.renameConversation(q.actor, body(q))));
  r.delete('/ai/conversation', h((q) => aiService.deleteConversation(q.actor, body(q))));
  r.get('/ai/conversation/:conversationId', h((q) => aiService.conversationDetail(q.actor, q.params.conversationId, q.query)));
  r.post('/ai/chat/cancel', h(async (q) => agent.cancelTurn(q.actor, body(q).conversationId)));
  r.post('/ai/chat', chatHandler);
  r.post('/ai/attachment', image, h((q) => aiService.uploadAttachment(q.actor, q.file, saveFile)));
  r.get('/ai/action', h((q) => aiService.listActions(q.actor, q.query)));
  r.post('/ai/action/confirm', h((q) => guard.confirmActions(q.actor, body(q))));
  r.post('/ai/action/reject', h((q) => guard.rejectActions(q.actor, body(q))));
  r.get('/ai/tools', h((q) => aiService.listTools(q.actor)));
  r.get('/ai/settings', h((q) => aiService.settingsGet(q.actor)));
  r.put('/ai/settings', h((q) => aiService.settingsUpdate(q.actor, body(q))));
  r.get('/ai/suggestion', h((q) => suggestions.listSuggestions(q.actor, q.query)));
  r.post('/ai/suggestion/refresh', h((q) => suggestions.refreshSuggestions(q.actor)));
  r.post('/ai/suggestion/accept', h((q) => suggestions.acceptSuggestion(q.actor, body(q))));
  r.post('/ai/suggestion/dismiss', h((q) => suggestions.dismissSuggestion(q.actor, body(q))));
  r.get('/ai/usage', h((q) => aiService.usage(q.actor, q.query)));

  return r;
}

/** POST ai/chat: JSON, hoặc text/event-stream khi stream = true (Bảng 34). */
async function chatHandler(req, res) {
  const b = body(req);
  const stream = b.stream === true || b.stream === 'true';
  if (!stream) return send(res, await agent.chat(req.actor, b));

  let conversationId = null;
  let started = false;
  const emit = (event, data) => {
    if (!started) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      started = true;
    }
    if (event === 'conversation') conversationId = data.conversationId;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  // Ứng dụng đóng kết nối giữa chừng -> hủy lượt.
  res.on('close', () => {
    if (!res.writableFinished && conversationId) agent.cancelTurn(req.actor, conversationId);
  });
  try {
    const out = await agent.chat(req.actor, b, emit);
    emit('done', { code: out.code, message: out.message, data: out.data });
    res.end();
  } catch (e) {
    if (!started) throw e; // chưa gửi header: trả lỗi JSON thông thường
    if (!(e instanceof ApiError)) emit('error', { code: '00008', message: 'Đã xảy ra lỗi máy chủ nội bộ, vui lòng thử lại.' });
    res.end();
  }
}
