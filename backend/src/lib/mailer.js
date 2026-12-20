import { config } from '../config.js';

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
      // Host chặn cổng SMTP thì báo lỗi nhanh thay vì treo yêu cầu đăng ký hàng chục giây.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transport;
}

/** "Tên <địa chỉ>" hoặc "địa chỉ" -> { name, email } theo định dạng của API Brevo. */
function parseSender(from) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from || '');
  return m ? { name: m[1].trim() || 'Pantrio', email: m[2].trim() } : { name: 'Pantrio', email: String(from || '').trim() };
}

async function sendViaBrevoApi(to, subject, text) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': config.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: parseSender(config.mailFrom), to: [{ email: to }], subject, textContent: text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Brevo API ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/** Gửi mã OTP. Chưa cấu hình SMTP thì in ra console (chạy cục bộ). */
export async function sendOtpMail(email, code, purpose) {
  const subject = purpose === 'reset' ? 'Mã đặt lại mật khẩu - Đi chợ tiện lợi' : 'Mã xác minh email - Đi chợ tiện lợi';
  const text = `Mã của bạn là: ${code}\nMã có hiệu lực trong ${config.otpTtlMin} phút. Không chia sẻ mã này cho người khác.`;
  if (config.logOtp) console.log(`\n  ┌─ [OTP] ${purpose === 'reset' ? 'Đặt lại mật khẩu' : 'Xác minh email'} cho ${email}: ${code}\n  └─ (hiệu lực ${config.otpTtlMin} phút)\n`);
  if (config.brevoApiKey) return sendViaBrevoApi(email, subject, text);
  const t = await getTransport();
  if (t) await t.sendMail({ from: config.smtp.from, to: email, subject, text });
}
