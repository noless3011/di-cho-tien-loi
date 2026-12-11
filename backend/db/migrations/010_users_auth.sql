-- 010 (Thịnh): tài khoản, phiên đăng nhập, mã xác minh email.
-- Bảng của module khác tham chiếu users(id) nên dùng ON DELETE CASCADE hoặc ON DELETE SET NULL
-- để API "Delete user" xóa được tài khoản.

CREATE TABLE users (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email             VARCHAR(254) NOT NULL,
  password_hash     TEXT NOT NULL,
  name              VARCHAR(30) NOT NULL,
  username          VARCHAR(15),
  language          VARCHAR(5) NOT NULL DEFAULT 'vi',
  timezone          VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  gender            VARCHAR(10) CHECK (gender IN ('male', 'female', 'other')),
  birth_date        DATE,
  device_id         TEXT,
  image_url         TEXT,
  system_role       VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (system_role IN ('user', 'admin')),
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,          -- quản trị viên khóa/mở khóa (UC11)
  email_verified_at TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_ci ON users (lower(email));
CREATE UNIQUE INDEX users_username_ci ON users (lower(username));

-- Refresh token chỉ lưu dạng băm; mỗi lần làm mới thì thu hồi token cũ (rotation).
CREATE TABLE auth_sessions (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id            BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash CHAR(64) NOT NULL UNIQUE,
  device_id          TEXT,
  expires_at         TIMESTAMPTZ NOT NULL,
  revoked_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX auth_sessions_user ON auth_sessions (user_id);

-- Mã xác minh 6 số gửi qua email. purpose: verify | reset | reset_confirmed
CREATE TABLE verification_codes (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose       VARCHAR(20) NOT NULL CHECK (purpose IN ('verify', 'reset', 'reset_confirmed')),
  token_hash    CHAR(64) NOT NULL UNIQUE,
  code_hash     CHAR(64) NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  expires_at    TIMESTAMPTZ NOT NULL,
  used_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX verification_codes_user ON verification_codes (user_id, purpose);
