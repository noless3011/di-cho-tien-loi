-- 011 (Thịnh): nhật ký hệ thống, ghi qua writeLog() trong src/core/logger.js; đọc qua GET admin/logs (Khánh).
CREATE TABLE system_logs (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action      VARCHAR(100) NOT NULL,          -- ví dụ: user.login, fridge.create
  entity_type VARCHAR(50),
  entity_id   BIGINT,
  detail      JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX system_logs_time ON system_logs (created_at DESC);
CREATE INDEX system_logs_user ON system_logs (user_id, created_at DESC);
