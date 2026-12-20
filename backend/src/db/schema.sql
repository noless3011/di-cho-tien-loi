-- Lược đồ CSDL mức logic theo báo cáo (Bảng 8-28), PostgreSQL.
-- Khóa BIGINT identity, thời gian TIMESTAMPTZ.
-- Bổ sung so với báo cáo (để phục vụ giao diện ứng dụng), đánh dấu [+]:
--   * Phạm vi dữ liệu: group_id HOẶC owner_user_id (người chưa vào nhóm dùng kho cá nhân) - CHECK đúng một giá trị.
--   * groups.name, fridge_items.location/version, trạng thái mua của shopping_tasks,
--     recipe_ingredients, meal_plans.recipe_id, notifications, stock_events.
-- Chạy lặp lại an toàn (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS users (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email             VARCHAR(254) NOT NULL,
  password_hash     TEXT NOT NULL,
  name              VARCHAR(29) NOT NULL,
  username          VARCHAR(14),
  language          VARCHAR(10) NOT NULL DEFAULT 'vi',
  timezone          VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  device_id         TEXT,
  image_url         TEXT,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified_at TIMESTAMPTZ,
  system_role       VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (system_role IN ('user', 'admin')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_ci ON users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS users_username_ci ON users (lower(username));

CREATE TABLE IF NOT EXISTS groups (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       VARCHAR(100) NOT NULL DEFAULT 'Nhóm gia đình', -- [+]
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id  BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role      VARCHAR(10) NOT NULL CHECK (role IN ('admin', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id),
  UNIQUE (user_id) -- một người thuộc tối đa một nhóm (mã 00093, 00099)
);

CREATE TABLE IF NOT EXISTS categories (
  id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(100) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS categories_name_ci ON categories (lower(btrim(name)));

CREATE TABLE IF NOT EXISTS units (
  id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(100) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS units_name_ci ON units (lower(btrim(name)));

-- group_id NULL = thực phẩm dùng chung của hệ thống hoặc của người chưa vào nhóm (created_by).
CREATE TABLE IF NOT EXISTS foods (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id    BIGINT REFERENCES groups(id) ON DELETE SET NULL,
  category_id BIGINT NOT NULL REFERENCES categories(id),
  unit_id     BIGINT NOT NULL REFERENCES units(id),
  name        VARCHAR(150) NOT NULL,
  image_url   TEXT,
  created_by  BIGINT REFERENCES users(id) ON DELETE SET NULL, -- [+]
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS foods_name_ci ON foods (lower(btrim(name))); -- UNIQUE toàn hệ thống

CREATE TABLE IF NOT EXISTS fridge_items (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id      BIGINT REFERENCES groups(id) ON DELETE CASCADE,
  owner_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE, -- [+]
  food_id       BIGINT NOT NULL REFERENCES foods(id),
  quantity      NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
  use_within    TIMESTAMPTZ NOT NULL,
  note          TEXT,
  location      VARCHAR(10) NOT NULL DEFAULT 'cool' CHECK (location IN ('cool', 'freezer', 'other')), -- [+]
  version       INTEGER NOT NULL DEFAULT 1, -- [+] khóa lạc quan
  purchased_at  TIMESTAMPTZ, -- [+]
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(group_id, owner_user_id) = 1)
);
CREATE INDEX IF NOT EXISTS fridge_scope ON fridge_items (group_id, owner_user_id, use_within);

CREATE TABLE IF NOT EXISTS shopping_lists (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id         BIGINT REFERENCES groups(id) ON DELETE CASCADE,
  owner_user_id    BIGINT REFERENCES users(id) ON DELETE CASCADE,
  assigned_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  name             VARCHAR(150) NOT NULL CHECK (btrim(name) <> ''),
  note             TEXT,
  shopping_date    DATE,
  created_by       BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at     TIMESTAMPTZ,
  CHECK (num_nonnulls(group_id, owner_user_id) = 1)
);

CREATE TABLE IF NOT EXISTS shopping_tasks (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  list_id            BIGINT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
  food_id            BIGINT NOT NULL REFERENCES foods(id),
  quantity           NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
  note               TEXT,
  status             VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'bought', 'in_fridge')), -- [+]
  purchased_quantity NUMERIC(12,3),
  purchased_by       BIGINT REFERENCES users(id) ON DELETE SET NULL,
  purchased_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS shopping_tasks_list ON shopping_tasks (list_id);

CREATE TABLE IF NOT EXISTS recipes (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id      BIGINT REFERENCES groups(id) ON DELETE CASCADE,
  owner_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  food_id       BIGINT NOT NULL REFERENCES foods(id),
  created_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  name          VARCHAR(150) NOT NULL CHECK (btrim(name) <> ''),
  description   TEXT NOT NULL DEFAULT '',
  html_content  TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(group_id, owner_user_id) = 1)
);

CREATE TABLE IF NOT EXISTS recipe_ingredients ( -- [+]
  recipe_id BIGINT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  food_id   BIGINT NOT NULL REFERENCES foods(id),
  quantity  NUMERIC(12,3),
  PRIMARY KEY (recipe_id, food_id)
);

CREATE TABLE IF NOT EXISTS meal_plans (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id      BIGINT REFERENCES groups(id) ON DELETE CASCADE,
  owner_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  food_id       BIGINT NOT NULL REFERENCES foods(id),
  recipe_id     BIGINT REFERENCES recipes(id) ON DELETE CASCADE, -- [+]
  planned_at    TIMESTAMPTZ NOT NULL,
  plan_date     DATE NOT NULL,
  meal_name     VARCHAR(10) NOT NULL CHECK (meal_name IN ('sáng', 'trưa', 'tối')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(group_id, owner_user_id) = 1)
);
CREATE INDEX IF NOT EXISTS meal_plans_date ON meal_plans (plan_date);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id            BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  expires_at         TIMESTAMPTZ NOT NULL,
  revoked_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_verifications (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose       VARCHAR(20) NOT NULL DEFAULT 'verify', -- [+] verify | reset | reset_confirmed
  code_hash     TEXT NOT NULL,
  token_hash    TEXT NOT NULL UNIQUE,
  expires_at    TIMESTAMPTZ NOT NULL,
  used_at       TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0)
);

-- ===================== Mô-đun AI Agent (Bảng 22-28) =====================
CREATE TABLE IF NOT EXISTS ai_conversations (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id         BIGINT REFERENCES groups(id) ON DELETE SET NULL,
  title            VARCHAR(150) NOT NULL DEFAULT 'Cuộc hội thoại mới',
  status           VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  summary          TEXT,
  context_start_id BIGINT, -- [+] tin nhắn đầu tiên sau lần rút gọn gần nhất
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_conversations_user ON ai_conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_messages (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id BIGINT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  role            VARCHAR(10) NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content         JSONB NOT NULL,
  input_tokens    INTEGER CHECK (input_tokens >= 0),
  output_tokens   INTEGER CHECK (output_tokens >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_messages_conv ON ai_messages (conversation_id, id);

CREATE TABLE IF NOT EXISTS ai_actions (
  id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id      BIGINT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  message_id           BIGINT REFERENCES ai_messages(id) ON DELETE SET NULL,
  user_id              BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id             BIGINT REFERENCES groups(id) ON DELETE SET NULL,
  tool_name            VARCHAR(64) NOT NULL,
  risk_level           VARCHAR(12) NOT NULL CHECK (risk_level IN ('read', 'write', 'destructive')),
  arguments            JSONB NOT NULL,
  summary              VARCHAR(300) NOT NULL,
  status               VARCHAR(12) NOT NULL CHECK (status IN ('proposed', 'executing', 'executed', 'rejected', 'failed', 'expired')),
  depends_on_action_id BIGINT REFERENCES ai_actions(id) ON DELETE SET NULL,
  result_code          VARCHAR(10),
  result               JSONB,
  expires_at           TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at           TIMESTAMPTZ,
  executed_at          TIMESTAMPTZ,
  CHECK (status <> 'proposed' OR expires_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ai_actions_user ON ai_actions (user_id, status);

CREATE TABLE IF NOT EXISTS ai_attachments (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id BIGINT REFERENCES ai_conversations(id) ON DELETE CASCADE,
  file_url        TEXT NOT NULL,
  mime_type       VARCHAR(30) NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes      INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_user_settings (
  user_id            BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled            BOOLEAN NOT NULL DEFAULT TRUE,
  auto_execute_level VARCHAR(10) NOT NULL DEFAULT 'read' CHECK (auto_execute_level IN ('read', 'write')),
  daily_token_limit  INTEGER NOT NULL DEFAULT 200000 CHECK (daily_token_limit > 0),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_usage_daily (
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date    DATE NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  input_tokens  BIGINT NOT NULL DEFAULT 0,
  output_tokens BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, usage_date)
);

CREATE TABLE IF NOT EXISTS ai_suggestions (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id      BIGINT REFERENCES groups(id) ON DELETE CASCADE,
  owner_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE, -- [+]
  type          VARCHAR(30) NOT NULL CHECK (type IN ('expiring_food', 'shopping_from_plan', 'low_stock')),
  dedupe_key    VARCHAR(200) NOT NULL,
  title         VARCHAR(200) NOT NULL,
  payload       JSONB NOT NULL,
  status        VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'dismissed', 'expired')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL,
  decided_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  decided_at    TIMESTAMPTZ,
  CHECK (num_nonnulls(group_id, owner_user_id) = 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_suggestions_dedupe
  ON ai_suggestions (COALESCE(group_id, 0), COALESCE(owner_user_id, 0), type, dedupe_key);

CREATE TABLE IF NOT EXISTS audit_logs (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action        VARCHAR(100) NOT NULL,
  entity_type   VARCHAR(64),
  entity_id     BIGINT,
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata      JSONB NOT NULL DEFAULT '{}',
  source        VARCHAR(10) NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'ai', 'system', 'admin')),
  ai_action_id  BIGINT REFERENCES ai_actions(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS audit_logs_time ON audit_logs (occurred_at DESC);

-- ===================== Bổ sung cho giao diện [+] =====================
CREATE TABLE IF NOT EXISTS notifications (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       VARCHAR(30) NOT NULL,
  title      VARCHAR(200) NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  data       JSONB NOT NULL DEFAULT '{}',
  dedupe_key VARCHAR(200),
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

-- Lịch sử nhập/xuất kho phục vụ thống kê (UC10).
CREATE TABLE IF NOT EXISTS stock_events (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id      BIGINT REFERENCES groups(id) ON DELETE CASCADE,
  owner_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  type          VARCHAR(10) NOT NULL CHECK (type IN ('purchase', 'add', 'consume', 'discard', 'adjust', 'remove')),
  food_id       BIGINT NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  quantity      NUMERIC(12,3) NOT NULL,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  note          TEXT,
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(group_id, owner_user_id) = 1)
);
CREATE INDEX IF NOT EXISTS stock_events_time ON stock_events (occurred_at DESC);

-- Khóa idempotency cho thao tác mua/cất tủ lạnh (NFR10).
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key        VARCHAR(200) NOT NULL,
  response   JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

-- Token đẩy thông báo (FCM) của từng thiết bị; một người có thể đăng nhập nhiều thiết bị.
CREATE TABLE IF NOT EXISTS device_tokens (
  id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token     TEXT NOT NULL UNIQUE,
  platform  VARCHAR(10) NOT NULL DEFAULT 'android' CHECK (platform IN ('android', 'ios', 'web')),
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_tokens_user ON device_tokens (user_id);

-- Lời mời vào nhóm: người được mời phải chấp nhận mới trở thành thành viên (hiệu lực 7 ngày).
CREATE TABLE IF NOT EXISTS group_invites (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id        BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  invitee_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inviter_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  status          VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at      TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS group_invites_pending ON group_invites (group_id, invitee_user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS group_invites_invitee ON group_invites (invitee_user_id, status);
