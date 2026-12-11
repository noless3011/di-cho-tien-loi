// Gửi email (mã xác minh). Chưa cấu hình SMTP thì in mã ra console để chạy cục bộ.
import { config } from './config.js';

let transport = null;
async function getTransport() {
  if (!config.smtp) return null;
  if (!transport) {
    const nodemailer = (await import('nodemailer')).default;
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  return transport;
}

/** Thư đã gửi gần đây (chỉ dùng cho kiểm thử tự động). */
export const outbox = [];

/** Gửi mã xác minh. purpose: 'verify' (xác minh email) | 'reset' (đặt lại mật khẩu). */
export async function sendCodeMail(email, code, purpose) {
  const subject = purpose === 'reset' ? 'Mã đặt lại mật khẩu - Đi chợ tiện lợi' : 'Mã xác minh email - Đi chợ tiện lợi';
  const text = `Mã của bạn là: ${code}\nMã có hiệu lực trong ${config.otpTtlMin} phút. Không chia sẻ mã này cho người khác.`;
  if (config.env === 'test') {
    outbox.push({ email, code, purpose });
    return;
  }
  if (config.logOtp) console.log(`\n  [MÃ ${purpose === 'reset' ? 'ĐẶT LẠI MẬT KHẨU' : 'XÁC MINH'}] ${email}: ${code} (hiệu lực ${config.otpTtlMin} phút)\n`);
  const t = await getTransport();
  if (t) await t.sendMail({ from: config.smtp.from, to: email, subject, text });
}
