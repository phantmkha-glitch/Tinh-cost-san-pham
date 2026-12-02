-- =====================================================================
--  R&D - Tính toán và Tối ưu Giá thành Sản phẩm — cấu trúc CSDL Supabase
--  Cách dùng: Supabase > SQL Editor > New query > dán toàn bộ file > Run
--  Chạy lại nhiều lần vẫn an toàn.
-- =====================================================================

-- 1) Hồ sơ người dùng + phân quyền ----------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'rd' check (role in ('admin','rd','viewer')),
  created_at timestamptz default now()
);

-- Email Admin (đổi/thêm nếu cần)
create or replace function public.admin_emails() returns text[]
language sql immutable as $$ select array['phantmkha@gmail.com']::text[] $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
          case when lower(new.email) = any(public.admin_emails()) then 'admin' else 'rd' end)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create or replace function public.can_edit() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin','rd'))
$$;

-- Người dùng đã đăng ký trước khi chạy file này
insert into public.profiles (id, email, full_name, role)
select id, lower(email), split_part(email,'@',1),
       case when lower(email) = any(public.admin_emails()) then 'admin' else 'rd' end
from auth.users on conflict (id) do nothing;

-- 2) Các bảng dữ liệu (id + jsonb) ----------------------------------------
do $$
declare t text;
begin
  foreach t in array array['ingredients','packaging','settings','recipes','price_history'] loop
    execute format('create table if not exists public.%I (
      id text primary key,
      data jsonb not null default ''{}''::jsonb,
      updated_at timestamptz default now(),
      updated_by text,
      created_by uuid default auth.uid()
    )', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "doc" on public.%I', t);
    execute format('create policy "doc" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;

-- Danh mục: chỉ Admin được thêm/sửa/xoá
do $$
declare t text;
begin
  foreach t in array array['ingredients','packaging','settings','price_history'] loop
    execute format('drop policy if exists "admin ghi" on public.%I', t);
    execute format('create policy "admin ghi" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- Công thức: R&D và Admin được tạo/sửa; xoá: người tạo hoặc Admin
drop policy if exists "rd them" on public.recipes;
create policy "rd them" on public.recipes for insert to authenticated with check (public.can_edit());
drop policy if exists "rd sua" on public.recipes;
create policy "rd sua" on public.recipes for update to authenticated using (public.can_edit()) with check (public.can_edit());
drop policy if exists "rd xoa" on public.recipes;
create policy "rd xoa" on public.recipes for delete to authenticated using (public.is_admin() or created_by = auth.uid());

-- Hồ sơ: ai cũng xem; tự sửa tên; Admin đổi quyền
alter table public.profiles enable row level security;
drop policy if exists "xem ho so" on public.profiles;
create policy "xem ho so" on public.profiles for select to authenticated using (true);
drop policy if exists "sua ho so" on public.profiles;
create policy "sua ho so" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- Chặn người thường tự nâng quyền
create or replace function public.guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role <> old.role and not public.is_admin() then
    new.role := old.role;
  end if;
  return new;
end $$;
drop trigger if exists guard_role on public.profiles;
create trigger guard_role before update on public.profiles for each row execute function public.guard_role();

-- 3) Cấp quyền truy cập bảng cho người đã đăng nhập ------------------------
-- Project Supabase mới không tự cấp quyền bảng nữa; thiếu phần này app báo
-- "permission denied for table ...". RLS ở trên vẫn quyết định ai được làm gì.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.ingredients, public.packaging, public.settings,
  public.recipes, public.price_history
  to authenticated;
grant execute on function public.is_admin(), public.can_edit(), public.admin_emails() to authenticated;
-- Cho workflow keep-alive (dùng anon key) gọi được; RLS chỉ cho anon nhận danh sách rỗng.
grant usage on schema public to anon;
grant select on public.settings to anon;
