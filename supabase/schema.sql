-- =====================================================================
--  HỒ SƠ BN – HỘI CHẨN U XƯƠNG
--  Chạy toàn bộ file này 1 lần trong Supabase > SQL Editor > Run.
--  Chạy lại nhiều lần cũng không sao (không xoá dữ liệu).
-- =====================================================================

-- ---------- 1. BẢNG DỮ LIỆU ----------

create table if not exists public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  join_code   text not null unique
              default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  email            text,
  full_name        text not null default '',
  title            text not null default '',
  default_team_id  uuid references public.teams(id) on delete set null,
  created_at       timestamptz not null default now()
);

-- Mã bí mật để Phím tắt iOS gửi ảnh thẳng vào hộp thư (tuỳ chọn; chỉ chủ tài khoản xem được)
create table if not exists public.user_secrets (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  ingest_token  text not null unique
                default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);

create table if not exists public.team_members (
  team_id    uuid not null references public.teams(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'member' check (role in ('owner', 'member')),
  joined_at  timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table if not exists public.patients (
  id                  uuid primary key default gen_random_uuid(),
  team_id             uuid not null references public.teams(id) on delete cascade,
  full_name           text not null,
  birth_year          int,
  birth_date          date,
  gender              text,
  patient_code        text,
  diagnosis           text,
  history             text,                            -- bệnh sử
  treatment_plan      text,                            -- hướng điều trị
  referring_hospital  text,                            -- (bản 2.2 không còn hiển thị)
  notes               text,
  created_by          uuid references auth.users(id) on delete set null default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- Bản 2.1–2.2: thêm cột cho database đã tạo từ bản trước
alter table public.patients add column if not exists birth_date date;
alter table public.patients add column if not exists history text;
alter table public.patients add column if not exists treatment_plan text;
alter table public.patients add column if not exists surgery_date date;   -- ngày phẫu thuật (bản 2.13)
alter table public.patients add column if not exists surgery_time time;   -- giờ phẫu thuật (bản 2.13)

create table if not exists public.documents (
  id            uuid primary key default gen_random_uuid(),
  team_id       uuid not null references public.teams(id) on delete cascade,
  patient_id    uuid references public.patients(id) on delete set null,  -- null = đang ở Hộp thư
  storage_path  text not null,
  thumb_path    text,
  batch_id      text,
  source        text not null default 'app',          -- 'app' | 'shortcut'
  doc_type      text not null default 'chua_ro',      -- xquang | sieu_am | mri | ct_phoi | xa_hinh | gpb | hoi_chan | khac | chua_ro
  exam_date     date,
  body_part     text,
  summary       text,                                 -- kết luận (bác sĩ tự ghi, tuỳ chọn)
  note          text,
  uploaded_by   uuid references auth.users(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);

create index if not exists documents_team_patient_idx on public.documents (team_id, patient_id);
create index if not exists documents_team_batch_idx   on public.documents (team_id, batch_id);
create index if not exists patients_team_idx          on public.patients (team_id);
create index if not exists team_members_user_idx      on public.team_members (user_id);

-- ---------- 2. HÀM HỖ TRỢ PHÂN QUYỀN ----------
-- Đặt trong schema riêng "private": RLS dùng được, nhưng không mở ra API /rpc.

create schema if not exists private;

create or replace function private.is_member(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = t and user_id = auth.uid());
$$;

create or replace function private.is_owner(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members
                 where team_id = t and user_id = auth.uid() and role = 'owner');
$$;

-- Đường dẫn file dạng "<team_id>/<tên file>": kiểm tra người dùng thuộc nhóm đó
create or replace function private.is_member_path(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members
                 where team_id::text = split_part(p, '/', 1) and user_id = auth.uid());
$$;

create or replace function private.shares_team(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members a
                 join public.team_members b on a.team_id = b.team_id
                 where a.user_id = auth.uid() and b.user_id = other);
$$;

-- ---------- 3. TỰ TẠO HỒ SƠ KHI ĐĂNG KÝ ----------

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, title)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', ''),
          coalesce(new.raw_user_meta_data ->> 'title', ''))
  on conflict (id) do nothing;
  insert into public.user_secrets (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists patients_touch on public.patients;
create trigger patients_touch before update on public.patients
  for each row execute function public.touch_updated_at();

-- ---------- 4. NHÓM: TẠO / THAM GIA / ĐỔI MÃ ----------

create or replace function public.create_team(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Cần nhập tên nhóm'; end if;
  insert into teams (name, created_by) values (trim(p_name), auth.uid()) returning id into tid;
  insert into team_members (team_id, user_id, role) values (tid, auth.uid(), 'owner');
  update profiles set default_team_id = tid where id = auth.uid();
  return tid;
end $$;

create or replace function public.join_team(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập'; end if;
  select id into tid from teams where join_code = upper(trim(p_code));
  if tid is null then raise exception 'Mã nhóm không đúng'; end if;
  insert into team_members (team_id, user_id) values (tid, auth.uid()) on conflict do nothing;
  update profiles set default_team_id = tid where id = auth.uid();
  return tid;
end $$;

create or replace function public.regenerate_join_code(t uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not private.is_owner(t) then raise exception 'Chỉ trưởng nhóm được đổi mã'; end if;
  c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  update teams set join_code = c where id = t;
  return c;
end $$;

create or replace function public.regenerate_ingest_token() returns text
language plpgsql security definer set search_path = public as $$
declare tok text;
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập'; end if;
  tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into user_secrets (user_id, ingest_token) values (auth.uid(), tok)
  on conflict (user_id) do update set ingest_token = excluded.ingest_token;
  return tok;
end $$;

-- ---------- 5. BẬT BẢO MẬT TỪNG DÒNG (RLS) ----------

alter table public.teams        enable row level security;
alter table public.profiles     enable row level security;
alter table public.user_secrets enable row level security;
alter table public.team_members enable row level security;
alter table public.patients     enable row level security;
alter table public.documents    enable row level security;

-- teams
drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select to authenticated using (private.is_member(id));
drop policy if exists teams_update on public.teams;
create policy teams_update on public.teams for update to authenticated
  using (private.is_owner(id)) with check (private.is_owner(id));

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or private.shares_team(id));
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- user_secrets: chỉ chủ tài khoản đọc được
drop policy if exists secrets_select on public.user_secrets;
create policy secrets_select on public.user_secrets for select to authenticated
  using (user_id = auth.uid());

-- team_members
drop policy if exists members_select on public.team_members;
create policy members_select on public.team_members for select to authenticated
  using (private.is_member(team_id));
drop policy if exists members_delete on public.team_members;
create policy members_delete on public.team_members for delete to authenticated
  using (private.is_owner(team_id) or user_id = auth.uid());

-- patients
drop policy if exists patients_select on public.patients;
create policy patients_select on public.patients for select to authenticated
  using (private.is_member(team_id));
drop policy if exists patients_insert on public.patients;
create policy patients_insert on public.patients for insert to authenticated
  with check (private.is_member(team_id));
drop policy if exists patients_update on public.patients;
create policy patients_update on public.patients for update to authenticated
  using (private.is_member(team_id)) with check (private.is_member(team_id));
drop policy if exists patients_delete on public.patients;
create policy patients_delete on public.patients for delete to authenticated
  using (private.is_owner(team_id) or created_by = auth.uid());

-- documents
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (private.is_member(team_id));
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated
  with check (private.is_member(team_id));
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents for update to authenticated
  using (private.is_member(team_id)) with check (private.is_member(team_id));
drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents for delete to authenticated
  using (private.is_owner(team_id) or uploaded_by = auth.uid());

-- ---------- 6. KHO ẢNH (Storage, riêng tư) ----------

insert into storage.buckets (id, name, public)
values ('docs', 'docs', false)
on conflict (id) do nothing;

drop policy if exists docs_select on storage.objects;
create policy docs_select on storage.objects for select to authenticated
  using (bucket_id = 'docs' and private.is_member_path(name));
drop policy if exists docs_insert on storage.objects;
create policy docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'docs' and private.is_member_path(name));
drop policy if exists docs_update on storage.objects;
create policy docs_update on storage.objects for update to authenticated
  using (bucket_id = 'docs' and private.is_member_path(name));
drop policy if exists docs_delete on storage.objects;
create policy docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'docs' and private.is_member_path(name));

-- ---------- 7. CẬP NHẬT TRỰC TIẾP GIỮA CÁC MÁY (Realtime) ----------

do $$ begin
  alter publication supabase_realtime add table public.documents;
exception when duplicate_object or undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.patients;
exception when duplicate_object or undefined_object then null; end $$;

-- ---------- 8. CẤP QUYỀN CHO APP (bắt buộc với dự án Supabase tạo từ 2026) ----------
-- Supabase không còn tự mở bảng mới cho app; quyền xem/sửa từng dòng vẫn do RLS ở trên quyết định.

grant usage on schema public to anon, authenticated, service_role;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

grant select, insert, update, delete on table
  public.teams, public.profiles, public.user_secrets, public.team_members,
  public.patients, public.documents
to authenticated, service_role;

-- Hàm: người chưa đăng nhập (anon) không gọi được hàm nào
revoke all on function
  private.is_member(uuid), private.is_owner(uuid), private.is_member_path(text), private.shares_team(uuid),
  public.create_team(text), public.join_team(text),
  public.regenerate_join_code(uuid), public.regenerate_ingest_token()
from public, anon;

grant execute on function
  private.is_member(uuid), private.is_owner(uuid), private.is_member_path(text), private.shares_team(uuid),
  public.create_team(text), public.join_team(text),
  public.regenerate_join_code(uuid), public.regenerate_ingest_token()
to authenticated, service_role;

-- Hàm tự tạo hồ sơ khi đăng ký chỉ chạy qua trigger, không ai gọi trực tiếp
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------- 9. DỌN HÀM CŨ (bản 2.5 trở về trước để các hàm này ở schema public) ----------

drop function if exists public.is_member(uuid);
drop function if exists public.is_owner(uuid);
drop function if exists public.is_member_path(text);
drop function if exists public.shares_team(uuid);
