// Đẩy thông báo tới thiết bị qua Firebase Cloud Messaging (FCM).
// Không có khóa service account (PUSH_PROVIDER=off) thì bỏ qua êm: ứng dụng vẫn nhận thông báo qua hộp thư + polling.
// Không bao giờ ném lỗi ra ngoài: push hỏng không được làm hỏng nghiệp vụ.
import fs from 'node:fs';
import { config } from '../config.js';
import { query } from '../db/index.js';

let messaging = null; // khởi tạo lười, chỉ khi cần gửi
let initFailed = false;

function loadServiceAccount() {
  const { serviceAccountFile: file, serviceAccount: inline } = config.push;
  if (file) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const raw = inline.trim();
  return JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
}

async function getMessaging() {
  if (messaging || initFailed) return messaging;
  try {
    const { initializeApp, cert } = await import('firebase-admin/app');
    const { getMessaging: gm } = await import('firebase-admin/messaging');
    messaging = gm(initializeApp({ credential: cert(loadServiceAccount()) }));
    console.log('[Push] Đã khởi tạo Firebase Admin');
  } catch (e) {
    initFailed = true;
    console.error('[Push] Không khởi tạo được Firebase Admin, tạm tắt push:', e.message);
  }
  return messaging;
}

/** FCM chỉ nhận giá trị chuỗi trong data. */
const stringify = (data) => Object.fromEntries(Object.entries(data ?? {}).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));

const DEAD_TOKEN_CODES = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);

/** Gửi push tới mọi thiết bị của một người dùng. */
export async function sendPush(userId, { title, body, data = {} }) {
  try {
    if (config.push.provider === 'off') return;
    const tokens = (await query('SELECT token FROM device_tokens WHERE user_id = $1', [userId])).map((r) => r.token);
    if (!tokens.length) return;
    if (config.push.provider === 'log') {
      console.log(`[PUSH] user=${userId} devices=${tokens.length} title="${title}" type=${data.type ?? ''}`);
      return;
    }
    const m = await getMessaging();
    if (!m) return;
    const res = await m.sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: stringify(data),
      android: { priority: 'high', notification: { channelId: config.push.androidChannelId } },
    });
    const dead = tokens.filter((_, i) => !res.responses[i].success && DEAD_TOKEN_CODES.has(res.responses[i].error?.code));
    if (dead.length) await query('DELETE FROM device_tokens WHERE token = ANY($1::text[])', [dead]);
  } catch (e) {
    console.error('[Push] Gửi thất bại:', e.message);
  }
}
