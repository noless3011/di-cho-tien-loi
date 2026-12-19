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
    });
  }
  return transport;
}

/** Gửi mã OTP. Chưa cấu hình SMTP thì in ra console (chạy cục bộ). */
export async function sendOtpMail(email, code, purpose) {
  const subject = purpose === 'reset' ? 'Mã đặt lại mật khẩu - Đi chợ tiện lợi' : 'Mã xác minh email - Đi chợ tiện lợi';
  const text = `Mã của bạn là: ${code}\nMã có hiệu lực trong ${config.otpTtlMin} phút. Không chia sẻ mã này cho người khác.`;
  if (config.logOtp) console.log(`\n  ┌─ [OTP] ${purpose === 'reset' ? 'Đặt lại mật khẩu' : 'Xác minh email'} cho ${email}: ${code}\n  └─ (hiệu lực ${config.otpTtlMin} phút)\n`);
  const t = await getTransport();
  if (t) await t.sendMail({ from: config.smtp.from, to: email, subject, text });
}
