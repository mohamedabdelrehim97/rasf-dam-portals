-- =====================================================================
-- قاعدة بيانات منصات دام ورصف والعربات الفاخرة على Supabase
-- شغّل هذا الملف أولاً في SQL Editor، ثم ملفات 02_seed_*.sql بالترتيب.
-- =====================================================================

-- 1) الأعضاء والأدوار ------------------------------------------------
create table if not exists public.members (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  name       text,
  role       text not null default 'viewer'
             check (role in ('owner','admin','member','viewer')),
  portals    text[] not null default '{}',     -- {rasf,dam,arabat}
  created_at timestamptz not null default now()
);

-- كل مستخدم جديد يُنشأ بلا صلاحية، والمالك يمنحه دوره وبواباته.
create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.members(user_id,email,name,role,portals)
  values (new.id, new.email, split_part(new.email,'@',1), 'viewer', '{}'::text[])
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists trg_new_user on auth.users;
create trigger trg_new_user after insert on auth.users
  for each row execute function public.on_new_user();

-- 2) المستندات --------------------------------------------------------
-- كل بوابة × مجموعة × معرّف = مستند JSON، تماماً كما في قاعدة Claude.
create table if not exists public.docs (
  portal     text  not null check (portal in ('rasf','dam','arabat')),
  collection text  not null,
  id         text  not null,
  data       jsonb not null default '{}'::jsonb,
  updated_by uuid  default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (portal, collection, id)
);
create index if not exists docs_portal_collection on public.docs(portal, collection);

-- 3) سجل التاريخ: كل تعديل أو حذف يُحفظ نسخته السابقة، فلا يضيع شيء --
create table if not exists public.docs_history (
  hid        bigint generated always as identity primary key,
  portal     text, collection text, id text,
  op         text, old_data jsonb, new_data jsonb,
  changed_by uuid, changed_at timestamptz not null default now()
);
create index if not exists docs_history_key on public.docs_history(portal, collection, id, changed_at desc);

create or replace function public.docs_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into docs_history(portal,collection,id,op,old_data,changed_by)
    values (old.portal,old.collection,old.id,'DELETE',old.data,auth.uid());
    return old;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  if tg_op = 'UPDATE' then
    if new.data is distinct from old.data then
      insert into docs_history(portal,collection,id,op,old_data,new_data,changed_by)
      values (new.portal,new.collection,new.id,'UPDATE',old.data,new.data,auth.uid());
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_docs_touch on public.docs;
create trigger trg_docs_touch before insert or update or delete on public.docs
  for each row execute function public.docs_touch();

-- 4) دوال الصلاحيات -------------------------------------------------
create or replace function public.my_role(p_portal text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select case when p_portal = any(portals) then role else 'none' end
                   from members where user_id = auth.uid()), 'none')
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where user_id = auth.uid() and role = 'owner')
$$;

-- مجموعات لا يقرؤها إلا المالك والمشرف: البنوك والرواتب والمسارات المالية
create or replace function public.coll_admin_read(c text) returns boolean
language sql immutable as $$
  select c like 'bk\_%' or c in ('ca_pay','ca_wf')
$$;

-- مجموعات لا يكتب فيها إلا المالك والمشرف: الشركات والعلامات والإعدادات والبنوك
create or replace function public.coll_admin_write(c text) returns boolean
language sql immutable as $$
  select c in ('companies','brands') or c like '%\_companies' or c like '%\_settings'
      or c like 'bk\_%' or c in ('ca_pay','ca_wf')
$$;

-- مستندات لا يغيّرها إلا المالك: اعتماد الخطة، مصفوفة الصلاحيات واعتمادها
create or replace function public.doc_owner_only(c text, i text) returns boolean
language sql immutable as $$
  select c in ('st_approval','gv_doa','g_doa')
      or (c in ('gv_settings','g_settings') and i = 'doaApproval')
      or (c = 'st_signs')
$$;

create or replace function public.can_read(p text, c text) returns boolean
language sql stable as $$
  select case
    when my_role(p) in ('owner','admin') then true
    when my_role(p) in ('member','viewer') then not coll_admin_read(c)
    else false end
$$;

create or replace function public.can_write(p text, c text, i text) returns boolean
language sql stable as $$
  select case
    when my_role(p) = 'owner' then true
    when c = 'st_signs' and i = auth.uid()::text and my_role(p) in ('admin','member') then true
    when doc_owner_only(c, i) then false
    when my_role(p) = 'admin' then true
    when my_role(p) = 'member' then not coll_admin_write(c)
    else false end
$$;

-- 5) أمان الصفوف ----------------------------------------------------
alter table public.members      enable row level security;
alter table public.docs         enable row level security;
alter table public.docs_history enable row level security;

drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (true);
drop policy if exists members_owner on public.members;
create policy members_owner on public.members for all to authenticated
  using (is_owner()) with check (is_owner());

drop policy if exists docs_select on public.docs;
create policy docs_select on public.docs for select to authenticated using (can_read(portal, collection));
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated with check (can_write(portal, collection, id));
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated
  using (can_write(portal, collection, id)) with check (can_write(portal, collection, id));
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated using (can_write(portal, collection, id));

drop policy if exists hist_owner on public.docs_history;
create policy hist_owner on public.docs_history for select to authenticated
  using (my_role(portal) = 'owner');

-- 6) دمج جزئي ذرّي (update و set مع merge) -------------------------
create or replace function public.doc_merge(p_portal text, p_collection text, p_id text, p_patch jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into docs(portal,collection,id,data) values (p_portal,p_collection,p_id,p_patch)
  on conflict (portal,collection,id) do update set data = docs.data || excluded.data;
end $$;

-- استرجاع نسخة سابقة من سجل التاريخ (للمالك)
create or replace function public.doc_restore(p_hid bigint) returns void
language plpgsql security invoker set search_path = public as $$
declare h docs_history;
begin
  select * into h from docs_history where hid = p_hid;
  if h.hid is null then raise exception 'not found'; end if;
  insert into docs(portal,collection,id,data) values (h.portal,h.collection,h.id,h.old_data)
  on conflict (portal,collection,id) do update set data = excluded.data;
end $$;

-- 7) التحديث اللحظي -------------------------------------------------
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 8) تخزين المرفقات --------------------------------------------------
insert into storage.buckets (id, name, public) values ('files','files', false)
  on conflict (id) do nothing;

drop policy if exists files_read on storage.objects;
create policy files_read on storage.objects for select to authenticated
  using (bucket_id = 'files' and my_role(split_part(name,'/',1)) <> 'none');
drop policy if exists files_write on storage.objects;
create policy files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and my_role(split_part(name,'/',1)) in ('owner','admin','member'));
drop policy if exists files_delete on storage.objects;
create policy files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'files' and my_role(split_part(name,'/',1)) in ('owner','admin'));

-- 9) منح الوصول لدور المستخدمين المسجّلين (تحكمه سياسات الصفوف أعلاه)
grant select, insert, update, delete on public.docs, public.members to authenticated;
grant select on public.docs_history to authenticated;
grant execute on function public.doc_merge(text,text,text,jsonb), public.doc_restore(bigint) to authenticated;
revoke all on public.docs, public.members, public.docs_history from anon;

-- تشديد صلاحيات الدوال
revoke execute on function public.docs_touch(), public.on_new_user() from public, anon, authenticated;
revoke execute on function public.my_role(text), public.is_owner() from public, anon;
grant execute on function public.my_role(text), public.is_owner() to authenticated;

-- ===== إدارة المستخدمين (دعوات، ومنع خلوّ البوابات من مالك، ومنح الصلاحية بالبريد) =====
create table if not exists public.member_invites (
  email text primary key,
  role text not null check (role in ('owner','admin','member','viewer')),
  portals text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.member_invites enable row level security;
create policy invites_owner on public.member_invites for all to authenticated using (public.is_owner()) with check (public.is_owner());
grant select, insert, update, delete on public.member_invites to authenticated;
revoke all on public.member_invites from anon;

create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv member_invites;
begin
  select * into inv from member_invites where lower(email) = lower(new.email);
  insert into public.members(user_id,email,name,role,portals)
  values (new.id, new.email, split_part(new.email,'@',1), coalesce(inv.role,'viewer'), coalesce(inv.portals,'{}'::text[]))
  on conflict (user_id) do nothing;
  return new;
end $$;

create or replace function public.keep_one_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (new.role <> 'owner' or not (new.portals @> '{rasf,dam,arabat}')) then
    if not exists (select 1 from members where role = 'owner' and user_id <> old.user_id) then
      raise exception 'لا بد من بقاء مالك واحد على الأقل';
    end if;
  end if;
  return new;
end $$;
create trigger trg_keep_one_owner before update on public.members for each row execute function public.keep_one_owner();

create or replace function public.set_member_access(p_email text, p_role text, p_portals text[], p_name text default null)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not is_owner() then raise exception 'للمالك فقط'; end if;
  if p_role not in ('owner','admin','member','viewer') then raise exception 'دور غير صحيح'; end if;
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then
    insert into member_invites(email, role, portals) values (lower(p_email), p_role, coalesce(p_portals,'{}'))
    on conflict (email) do update set role = excluded.role, portals = excluded.portals;
    return 'invited';
  end if;
  insert into members(user_id, email, name, role, portals)
  values (uid, p_email, coalesce(nullif(p_name,''), split_part(p_email,'@',1)), p_role, coalesce(p_portals,'{}'))
  on conflict (user_id) do update set role = excluded.role, portals = excluded.portals, name = coalesce(nullif(p_name,''), members.name);
  return 'updated';
end $$;
revoke execute on function public.on_new_user(), public.keep_one_owner() from public, anon, authenticated;
revoke execute on function public.set_member_access(text,text,text[],text) from public, anon;
grant execute on function public.set_member_access(text,text,text[],text) to authenticated;

-- الدوال على السيرفر (ai و manage-users) تقرأ العضوية بدور الخدمة
grant usage on schema public to service_role;
grant select, insert, update on public.members, public.member_invites to service_role;

-- ===== رؤساء القطاعات: يكتب كل رئيس قطاع في بيانات الاستراتيجية الخاصة بقطاعه فقط =====
alter table public.members add column if not exists sector text;
alter table public.member_invites add column if not exists sector text;
create or replace function public.my_sector() returns text
language sql stable security definer set search_path = public as $$ select sector from members where user_id = auth.uid() $$;
create or replace function public.sector_ok(c text, d jsonb) returns boolean
language sql stable set search_path = public as $$
  select case
    when my_sector() is null then true
    when c not like 'st\_%' then true
    when c in ('st_requests','st_kpis') then d->>'sec' = my_sector()
    when c in ('st_projects','st_risks') then d->>'owner' = my_sector()
    else false end $$;
alter policy docs_insert on public.docs with check (can_write(portal, collection, id) and sector_ok(collection, data));
alter policy docs_update on public.docs using (can_write(portal, collection, id) and sector_ok(collection, data))
  with check (can_write(portal, collection, id) and sector_ok(collection, data));
alter policy docs_delete on public.docs using (can_write(portal, collection, id) and sector_ok(collection, data));
-- ومشغّل إنشاء الحساب ينقل القطاع من الدعوة (انظر on_new_user)

-- تشديد: رئيس القطاع لا يكتب إلا بيانات قطاعه في طلب البيانات، ولا شيء غيره في أي منصة
create or replace function public.sector_ok(c text, d jsonb) returns boolean
language sql stable set search_path = public as $$
  select case
    when my_sector() is null then true
    when c in ('st_requests','st_kpis','st_extras') then d->>'sec' = my_sector()
    when c = 'st_projects' then d->>'owner' = my_sector()
    when c = 'st_budget' then d->>'ent' = my_sector()
    else false end $$;

-- المالك لا يقيّده القطاع أبداً
create or replace function public.sector_ok(c text, d jsonb) returns boolean
language sql stable set search_path = public as $$
  select case
    when is_owner() then true
    when my_sector() is null then true
    when c in ('st_requests','st_kpis','st_extras') then d->>'sec' = my_sector()
    when c = 'st_projects' then d->>'owner' = my_sector()
    when c = 'st_budget' then d->>'ent' = my_sector()
    else false end $$;

-- واجهة البوابات: hm_settings (التطلع والرسالة) و hm_ann (الإعلانات) للمالك والمشرف فقط
create or replace function public.coll_admin_write(c text) returns boolean
language sql immutable set search_path to 'public' as $$
  select c in ('companies','brands') or c like '%\_companies' or c like '%\_settings'
      or c like 'bk\_%' or c in ('ca_pay','ca_wf') or c like 'hm\_%'
$$;

-- البوابة الاستثمارية (portal = 'inv'): قوائم الدخل في iv_is، والكتابة للمالك والمشرف فقط
alter table public.docs drop constraint if exists docs_portal_check;
alter table public.docs add constraint docs_portal_check check (portal = any (array['rasf','dam','arabat','inv']));
create or replace function public.coll_admin_write(c text) returns boolean
language sql immutable set search_path to 'public' as $$
  select c in ('companies','brands') or c like '%\_companies' or c like '%\_settings'
      or c like 'bk\_%' or c in ('ca_pay','ca_wf') or c like 'hm\_%' or c like 'iv\_%'
$$;
