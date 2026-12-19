-- Khóa "Data API" công khai của Supabase.
-- Supabase tự mở mọi bảng trong schema public cho khóa công khai (anon) qua PostgREST. Dữ liệu AI Balance chỉ được
-- truy cập thông qua máy chủ/Edge Function (kết nối bằng quyền riêng), nên ở đây:
--   1) bật Row Level Security cho MỌI bảng và KHÔNG tạo policy nào  => anon/authenticated không đọc/ghi được gì;
--   2) thu hồi mọi quyền của anon/authenticated trên bảng, và cả với bảng tạo sau này.
-- Trên PostgreSQL thường (không có vai trò anon/authenticated) phần 2 tự bỏ qua; phần 1 vô hại.
DO $$
DECLARE
  t record;
  r text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;
