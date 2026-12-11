// Seed 010 (Thịnh): tài khoản mẫu, mật khẩu chung "123456", đều đã xác minh email.
// Module khác thêm file seed riêng theo dải số của mình (020_..., 030_...).
import bcrypt from 'bcryptjs';

export const DEMO_PASSWORD = '123456';

export const DEMO_USERS = [
  { email: 'admin@gmail.com', name: 'Quản trị viên', username: 'admin', system_role: 'admin' },
  { email: 'leader@gmail.com', name: 'Trưởng nhóm', username: 'leader' },
  { email: 'member@gmail.com', name: 'Thành viên', username: 'member' },
  { email: 'con@gmail.com', name: 'Con gái', username: 'con' },
  { email: 'test1@gmail.com', name: 'Người dùng 1', username: 'test1' },
  { email: 'test2@gmail.com', name: 'Người dùng 2', username: 'test2' },
];

export default async function seed({ query }) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const u of DEMO_USERS) {
    await query(
      `INSERT INTO users (email, password_hash, name, username, system_role, email_verified_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT DO NOTHING`,
      [u.email, hash, u.name, u.username, u.system_role ?? 'user'],
    );
  }
}
