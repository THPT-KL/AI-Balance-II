-- AI Balance: cấu trúc database ban đầu.
-- Mỗi bảng có ghi chú ngắn: bảng này lưu gì, ai được xem.

-- ===== 1. Dữ liệu trường (công khai với học sinh đã tham gia) =====

CREATE TABLE school_years (
  id          TEXT PRIMARY KEY,                 -- ví dụ '2025-2026'
  label       TEXT NOT NULL,
  is_current  BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX one_current_school_year ON school_years (is_current) WHERE is_current;

CREATE TABLE classes (
  id      TEXT PRIMARY KEY,                     -- ví dụ '12A1'
  grade   SMALLINT NOT NULL CHECK (grade IN (10, 11, 12)),
  name    TEXT NOT NULL,
  active  BOOLEAN NOT NULL DEFAULT true
);

-- Mỗi khu vực trên bản đồ là một dòng dữ liệu (không hardcode trong giao diện).
CREATE TABLE map_areas (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  short_label     TEXT,
  kind            TEXT NOT NULL,                -- classroom, office, special_room, stairs, toilet, yard, facility, gate, path, stage, floor_label
  building        TEXT,                         -- 'A', 'B', 'C' hoặc NULL
  floor_label     TEXT,                         -- 'Trệt', 'Lầu', 'Lầu 1', 'Lầu 2'
  floor_status    TEXT NOT NULL DEFAULT 'none'
                  CHECK (floor_status IN ('none', 'confirmed', 'inferred', 'unknown')),
  x INT NOT NULL, y INT NOT NULL, w INT NOT NULL, h INT NOT NULL,
  position_status TEXT NOT NULL DEFAULT 'approximate',
  description     TEXT,
  source          TEXT NOT NULL DEFAULT 'so-do-truong-2025-2026',
  needs_review    BOOLEAN NOT NULL DEFAULT false,  -- true = cần người quản lý xác nhận
  review_note     TEXT,
  active          BOOLEAN NOT NULL DEFAULT true,
  sort_order      INT NOT NULL DEFAULT 0
);

-- Chức năng của ứng dụng gắn vào một khu vực (KHÁC với địa điểm thực tế của trường).
CREATE TABLE area_features (
  id           SERIAL PRIMARY KEY,
  area_id      TEXT NOT NULL REFERENCES map_areas(id) ON DELETE CASCADE,
  feature_key  TEXT NOT NULL,
  title        TEXT NOT NULL,
  description  TEXT,
  active       BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (area_id, feature_key)
);

-- Phòng nào dùng cho lớp nào, THEO TỪNG NĂM HỌC (không mặc định cố định).
CREATE TABLE room_assignments (
  id             SERIAL PRIMARY KEY,
  school_year_id TEXT NOT NULL REFERENCES school_years(id) ON DELETE CASCADE,
  area_id        TEXT NOT NULL REFERENCES map_areas(id) ON DELETE CASCADE,
  class_id       TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  source         TEXT NOT NULL DEFAULT 'so-do-truong',
  UNIQUE (school_year_id, area_id),
  UNIQUE (school_year_id, class_id)
);

-- ===== 2. Hồ sơ và đăng nhập =====

CREATE TABLE profiles (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),   -- ID nội bộ ngẫu nhiên
  display_name     TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 30),
  class_id         TEXT NOT NULL REFERENCES classes(id),
  role             TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'manager')),
  recovery_hash    TEXT NOT NULL UNIQUE,                         -- chỉ lưu bản băm của mã khôi phục
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  class_changed_at TIMESTAMPTZ
);
CREATE INDEX profiles_class_idx ON profiles (class_id);

-- Người quản lý hoạt động của lớp (do admin giao).
CREATE TABLE manager_classes (
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  class_id   TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  PRIMARY KEY (profile_id, class_id)
);

-- Tài khoản quản trị: có mật khẩu thật, tách hẳn khỏi hồ sơ học sinh.
CREATE TABLE admin_accounts (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash   TEXT PRIMARY KEY,                -- chỉ lưu bản băm của token
  subject_type TEXT NOT NULL CHECK (subject_type IN ('profile', 'admin')),
  subject_id   TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_subject_idx ON sessions (subject_type, subject_id);

-- ===== 3. Dữ liệu cá nhân (RIÊNG TƯ: chỉ chủ hồ sơ đọc được) =====

CREATE TABLE mood_entries (
  id         BIGSERIAL PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  emotion    TEXT NOT NULL,
  intensity  SMALLINT NOT NULL CHECK (intensity BETWEEN 1 AND 10),
  cause      TEXT NOT NULL,
  ai_urge    BOOLEAN NOT NULL DEFAULT false,    -- lúc đó có đang muốn mở chatbot AI không
  note       TEXT CHECK (note IS NULL OR char_length(note) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX mood_entries_profile_idx ON mood_entries (profile_id, created_at DESC);

CREATE TABLE pause_sessions (
  id             BIGSERIAL PRIMARY KEY,
  profile_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  started_at     TIMESTAMPTZ NOT NULL DEFAULT now(),   -- thời điểm do SERVER ghi
  finished_at    TIMESTAMPTZ,
  target_seconds INT NOT NULL DEFAULT 90,
  status         TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'completed', 'abandoned')),
  reflection     TEXT CHECK (reflection IS NULL OR reflection IN ('calmer', 'same', 'unsure'))
);
CREATE INDEX pause_sessions_profile_idx ON pause_sessions (profile_id, started_at DESC);

CREATE TABLE self_care_actions (
  id         BIGSERIAL PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  action_key TEXT NOT NULL,
  day        DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (profile_id, action_key, day)           -- bấm nhiều lần trong ngày chỉ tính 1
);

CREATE TABLE delay_challenges (
  id              BIGSERIAL PRIMARY KEY,
  profile_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  planned_minutes INT NOT NULL DEFAULT 15,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  completed_at    TIMESTAMPTZ,
  outcome         TEXT CHECK (outcome IS NULL OR outcome IN ('no_need', 'asked_differently', 'asked_anyway'))
);
CREATE UNIQUE INDEX one_active_delay ON delay_challenges (profile_id) WHERE status = 'active';

CREATE TABLE scenario_attempts (
  id          BIGSERIAL PRIMARY KEY,
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  chosen      TEXT NOT NULL CHECK (chosen IN ('green', 'yellow', 'red')),
  correct     BOOLEAN NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX scenario_attempts_profile_idx ON scenario_attempts (profile_id, scenario_id);

-- Công cụ "kiểm tra trước khi hỏi AI": chỉ lưu mục đích và màu đèn, KHÔNG lưu nội dung câu hỏi.
CREATE TABLE ai_check_logs (
  id         BIGSERIAL PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL,
  light      TEXT NOT NULL CHECK (light IN ('green', 'yellow', 'red')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ai_check_logs_profile_idx ON ai_check_logs (profile_id, created_at DESC);

CREATE TABLE real_connections (
  id         BIGSERIAL PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('friend', 'family', 'teacher', 'activity', 'other')),
  text       TEXT NOT NULL CHECK (char_length(text) BETWEEN 3 AND 300),
  day        DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX real_connections_profile_idx ON real_connections (profile_id, created_at DESC);

CREATE TABLE reflections (
  id         BIGSERIAL PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  topic      TEXT NOT NULL CHECK (topic IN ('ai-habit', 'week-review')),
  text       TEXT NOT NULL CHECK (char_length(text) BETWEEN 20 AND 600),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reflections_profile_idx ON reflections (profile_id, created_at DESC);

-- ===== 4. Nhiệm vụ, hoạt động lớp, điểm =====

CREATE TABLE missions (
  id            TEXT PRIMARY KEY,
  group_key     TEXT NOT NULL CHECK (group_key IN ('recognize', 'pause', 'ai', 'connect', 'class')),
  title         TEXT NOT NULL,
  goal          TEXT NOT NULL,
  content       TEXT NOT NULL,
  instructions  TEXT NOT NULL,
  criteria      JSONB NOT NULL,                  -- điều kiện hoàn thành, server kiểm tra từ dữ liệu thật
  points        INT NOT NULL CHECK (points >= 0),
  feedback      TEXT NOT NULL,
  week          SMALLINT CHECK (week IS NULL OR week BETWEEN 1 AND 4),
  sort_order    INT NOT NULL DEFAULT 0,
  active        BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE mission_progress (
  profile_id   UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  mission_id   TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  accepted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (profile_id, mission_id)
);

CREATE TABLE class_activities (
  id              SERIAL PRIMARY KEY,
  class_id        TEXT REFERENCES classes(id) ON DELETE CASCADE,   -- NULL = hoạt động toàn trường
  title           TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 80),
  description     TEXT NOT NULL CHECK (char_length(description) <= 1000),
  kind            TEXT NOT NULL DEFAULT 'challenge' CHECK (kind IN ('challenge', 'discussion', 'event', 'task')),
  points          INT NOT NULL DEFAULT 5 CHECK (points BETWEEN 0 AND 20),
  asks_response   BOOLEAN NOT NULL DEFAULT false,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  starts_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at         TIMESTAMPTZ,
  created_by_type TEXT NOT NULL CHECK (created_by_type IN ('admin', 'profile')),
  created_by_id   TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE activity_participations (
  activity_id INT NOT NULL REFERENCES class_activities(id) ON DELETE CASCADE,
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  response    TEXT CHECK (response IS NULL OR char_length(response) <= 400),
  shared      BOOLEAN NOT NULL DEFAULT false,   -- chỉ hiển thị cho lớp khi học sinh tự chọn chia sẻ
  hidden      BOOLEAN NOT NULL DEFAULT false,   -- người quản lý có thể ẩn nội dung không phù hợp
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, profile_id)
);

-- Sổ cái điểm: CHỈ server được ghi. Điểm lớp được tính từ sổ cái này.
CREATE TABLE points_ledger (
  id         BIGSERIAL PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  class_id   TEXT NOT NULL REFERENCES classes(id),      -- lớp tại thời điểm nhận điểm
  points     INT NOT NULL CHECK (points > 0),
  reason_key TEXT NOT NULL,
  ref        TEXT NOT NULL,
  group_key  TEXT NOT NULL CHECK (group_key IN ('practice', 'mission', 'activity')),
  day        DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (profile_id, reason_key, ref)                  -- chống nhận điểm trùng
);
CREATE INDEX points_ledger_class_idx ON points_ledger (class_id, created_at);
CREATE INDEX points_ledger_profile_idx ON points_ledger (profile_id, day);

-- ===== 5. Cài đặt và nhật ký quản trị =====

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE audit_log (
  id         BIGSERIAL PRIMARY KEY,
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  target     TEXT,
  detail     JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
