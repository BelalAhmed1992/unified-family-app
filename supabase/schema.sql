-- نظام شهد المحوسب: قاعدة البيانات. الصق الملف كاملاً في Supabase > SQL Editor ثم Run.
-- الجداول مغلقة تماماً، والوصول يتم فقط عبر الدوال أدناه التي تفحص صلاحية المستخدم.

create table if not exists public.app_orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  rev bigint not null default 0,   -- رقم آخر تغيير
  seq bigint not null default 0,   -- رقم آخر سند
  created_at timestamptz not null default now()
);
create table if not exists public.app_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid not null references public.app_orgs(id) on delete cascade,
  name text not null,
  admin boolean not null default false,
  active boolean not null default true,
  perms jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.app_records (
  org_id uuid not null references public.app_orgs(id) on delete cascade,
  coll text not null,
  id text not null,
  data jsonb not null,
  rev bigint not null,
  deleted boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (org_id, coll, id)
);
create index if not exists app_records_rev on public.app_records (org_id, rev);
create index if not exists app_records_pid on public.app_records (org_id, (data->>'pid')) where not deleted;

-- ربط حساب الدخول بصاحبه: pid = رقم السجل، k = مفتاح الزوجة أو الابن داخل السجل (فارغ لصاحب السجل)
alter table public.app_members add column if not exists pid text;
alter table public.app_members add column if not exists k text not null default '';
create unique index if not exists app_members_person on public.app_members (org_id, pid, k) where pid is not null;
-- الحسابات تُنشأ برقم الجوال مباشرة، فلا حاجة للرموز الشخصية السابقة
drop function if exists public.app_link(text);
drop function if exists public.app_invite(text, text, boolean);
drop function if exists public.app_use(uuid, uuid, text);
drop table if exists public.app_links;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

alter table public.app_orgs enable row level security;
alter table public.app_members enable row level security;
alter table public.app_records enable row level security;
revoke all on public.app_orgs, public.app_members, public.app_records from public, anon, authenticated;

-- ===== أدوات داخلية =====
create or replace function public.app_can(m public.app_members, k text) returns boolean
language sql immutable set search_path = '' as $$
  select m.admin or coalesce((m.perms->>k)::boolean, false)
$$;

-- هل أعطاه المدير أي صلاحية؟ من لا صلاحية له يقرأ بياناته فقط عبر app_mine
create or replace function public.app_any(m public.app_members) returns boolean
language sql immutable set search_path = '' as $$
  select m.admin or exists (select 1 from jsonb_each(m.perms) x where x.value = 'true'::jsonb)
$$;

create or replace function public.app_coll_ok(m public.app_members, coll text, d jsonb, w boolean) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when coll in ('tx','charges') then public.app_can(m, case d->>'book'
      when 'stall' then 'stall' when 'fund' then 'fund' when 'water' then 'utils'
      when 'elec' then 'utils' when 'rent' then 'rent' else 'debts' end)
    when coll = 'proofs' then public.app_can(m, 'fund')
    when coll in ('aids','aidr') then public.app_can(m, 'family')
    when coll in ('sales','items','buys') then public.app_can(m, 'stall')
    when coll = 'cycles' then public.app_can(m, 'utils')
    when coll in ('buildings','leases') then public.app_can(m, 'rent')
    when coll = 'books' then case when w then public.app_can(m, 'debts') else public.app_any(m) end
    when coll = 'templates' then public.app_can(m, 'msg')
    when coll = 'settings' then not w or public.app_can(m, 'settings')
    when coll = 'log' then case when w then public.app_any(m) else public.app_can(m, 'settings') end
    when coll = 'people' then public.app_any(m)
    else false end
$$;

-- حقول الأشخاص التي لا يراها ولا يعدلها من لا يملك صلاحيتها
create or replace function public.app_hidden(m public.app_members) returns text[]
language sql immutable set search_path = '' as $$
  select (case when public.app_can(m,'family') then '{}'::text[]
            else array['nid','wife','wifeId','members','address','notes','region','deps','father','family'] end)
      || (case when public.app_can(m,'fund') then '{}'::text[] else array['fund'] end)
$$;

create or replace function public.app_member() returns public.app_members
language plpgsql stable security definer set search_path = '' as $$
declare m public.app_members;
begin
  select * into m from public.app_members where user_id = auth.uid() and active;
  if not found then raise exception 'NOT_MEMBER'; end if;
  return m;
end $$;

-- ===== الحساب والعائلة =====
create or replace function public.app_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.user_id, 'name', m.name, 'admin', m.admin, 'active', m.active,
    'perms', m.perms, 'v', 8, 'pid', m.pid, 'k', m.k, 'org', o.id, 'orgName', o.name, 'rev', o.rev,
    'code', case when m.admin and m.active then o.code end)
  from public.app_members m join public.app_orgs o on o.id = m.org_id where m.user_id = auth.uid()
$$;

create or replace function public.app_newcode() returns text
language sql volatile set search_path = '' as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
$$;

create or replace function public.app_create(p_org text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  if auth.uid() is null then raise exception 'NO_AUTH'; end if;
  if exists (select 1 from public.app_members where user_id = auth.uid()) then raise exception 'ALREADY_MEMBER'; end if;
  if length(trim(p_org)) < 2 or length(trim(p_name)) < 2 then raise exception 'BAD_NAME'; end if;
  insert into public.app_orgs(name, code) values (left(trim(p_org),120), public.app_newcode()) returning id into o;
  insert into public.app_members(user_id, org_id, name, admin) values (auth.uid(), o, left(trim(p_name),80), true);
  return public.app_me();
end $$;

-- صاحب السجل (k فارغ) أو زوجته أو ابنه. null إذا لم يعد مسجلاً
create or replace function public.app_who(p_org uuid, p_pid text, p_k text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d jsonb; x jsonb; i int;
begin
  select data into d from public.app_records where org_id = p_org and coll = 'people' and id = p_pid and not deleted;
  if not found then return null; end if;
  if p_k = '' then return jsonb_build_object('name', d->>'name'); end if;
  if jsonb_typeof(d->'deps') is distinct from 'array' then return null; end if;
  for x in select value from jsonb_array_elements(d->'deps') loop
    if x->>'k' = p_k then
      return jsonb_build_object('name', x->>'name', 'rel', x->>'rel', 'nid', x->>'nid', 'birth', x->>'birth', 'mom', x->>'mom');
    end if;
    if x ? 'meta' and jsonb_typeof(x->'wk') = 'array' then
      i := null;
      select t.o into i from jsonb_array_elements_text(x->'wk') with ordinality t(v, o) where t.v = p_k limit 1;
      if i is not null then
        return jsonb_build_object('rel', 'زوجة', 'birth', x->'wb'->>(i - 1),
          'name', nullif(trim((regexp_split_to_array(coalesce(d->>'wife',''), '[،,\n]'))[i]), '—'),
          'nid', nullif(trim((regexp_split_to_array(coalesce(d->>'wifeId',''), '[،,\n]'))[i]), '—'));
      end if;
    end if;
  end loop;
  return null;
end $$;

-- المدير فقط: حساب برقم الجوال وكلمة المرور الافتراضية 123456789، ويغيّرها صاحبها.
-- p_user: إرجاع كلمة المرور إلى الافتراضية (وتغيير الرقم) لحساب موجود. p_pid/p_k: صاحب البيانات. وإلا فمستخدم للعمل باسم p_name
-- البريد الداخلي رقم@phone.invalid لا يُرسل إليه شيء، وكلمة المرور تُحفظ مشفّرة (bcrypt) كما يحفظها Supabase
create or replace function public.app_account(p_phone text, p_name text default null, p_pid text default null, p_k text default '', p_user uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.app_members := public.app_member();
  t public.app_members; w jsonb; id uuid; mail text; nm text; pw text := '123456789';
begin
  if not m.admin then raise exception 'NOT_ADMIN'; end if;
  if p_phone is null or p_phone !~ '^[0-9]{8,15}$' then raise exception 'BAD_PHONE'; end if;
  perform 1 from public.app_orgs where app_orgs.id = m.org_id for update;
  mail := p_phone || '@phone.invalid';
  select u.id into id from auth.users u where u.email = mail;

  if p_user is not null then
    select * into t from public.app_members where user_id = p_user and org_id = m.org_id;
    if not found then raise exception 'NOT_MEMBER'; end if;
    if not exists (select 1 from auth.users u where u.id = p_user and u.email like '%@phone.invalid') then raise exception 'EMAIL_ACCOUNT'; end if;
    if id is not null and id <> p_user then raise exception 'PHONE_USED'; end if;
    update auth.users u set email = mail, encrypted_password = extensions.crypt(pw, extensions.gen_salt('bf', 10)),
      raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb) || '{"tmp":true}'::jsonb, updated_at = now() where u.id = p_user;
    update auth.identities i set identity_data = i.identity_data || jsonb_build_object('email', mail), updated_at = now()
      where i.user_id = p_user and i.provider = 'email';
    delete from auth.sessions s where s.user_id = p_user;
    return jsonb_build_object('id', p_user, 'phone', p_phone, 'pw', pw);
  end if;

  if p_pid is not null then
    w := public.app_who(m.org_id, p_pid, coalesce(p_k,''));
    if w is null then raise exception 'NO_PERSON'; end if;
    if exists (select 1 from public.app_members where org_id = m.org_id and pid = p_pid and k = coalesce(p_k,'')) then raise exception 'LINKED'; end if;
  end if;
  nm := left(trim(coalesce(nullif(w->>'name',''), p_name, '')), 80);
  if length(nm) < 2 then raise exception 'BAD_NAME'; end if;

  if id is not null then
    -- نفس الرقم له حساب عمل في هذه العائلة، أو حساب لسجل لم يعد موجوداً: يُربط بدل تكراره
    select * into t from public.app_members where user_id = id and org_id = m.org_id;
    if found and p_pid is not null and (t.pid is null or public.app_who(m.org_id, t.pid, t.k) is null) then
      update public.app_members set pid = p_pid, k = coalesce(p_k,'') where user_id = id;
      return jsonb_build_object('id', id, 'phone', p_phone, 'linked', true);
    end if;
    raise exception 'PHONE_USED';
  end if;

  id := gen_random_uuid();
  insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
      phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', mail, extensions.crypt(pw, extensions.gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('name', nm, 'tmp', true), now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities(provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (id::text, id, jsonb_build_object('sub', id::text, 'email', mail, 'email_verified', true), 'email', now(), now());
  insert into public.app_members(user_id, org_id, name, pid, k)
    values (id, m.org_id, nm, p_pid, case when p_pid is null then '' else coalesce(p_k,'') end);
  return jsonb_build_object('id', id, 'phone', p_phone, 'pw', pw);
end $$;

-- بيانات صاحب الحساب وحده، للقراءة فقط. لا تعيد ملاحظات الإدارة ولا أرقام هويات غير أسرته
create or replace function public.app_mine() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.app_members := public.app_member(); d jsonb; w jsonb; st text;
begin
  if m.pid is null then return null; end if;
  w := public.app_who(m.org_id, m.pid, m.k);
  if w is null then return jsonb_build_object('gone', true); end if;
  select data into d from public.app_records where org_id = m.org_id and coll = 'people' and id = m.pid and not deleted;
  if m.k <> '' then
    return jsonb_build_object('who', w, 'head', jsonb_build_object('name', d->>'name', 'region', d->>'region', 'address', d->>'address'));
  end if;
  st := substring(coalesce(d->>'notes','') from '^\s*(زوجة شهيد|متعدد الزوجات|أعزب|متزوج|مطلقة|مطلق|أرملة|أرمل)\s*($|[-،,:])');
  return jsonb_build_object(
    'person', (select jsonb_object_agg(key, value) from jsonb_each(d)
        where key in ('id','name','phone','nid','family','region','members','wife','wifeId','address','father','fund','deps'))
      || jsonb_build_object('notes', coalesce(st,''))
      || case when jsonb_typeof(d->'fund') = 'object' then jsonb_build_object('fund', (d->'fund') - 'note') else '{}'::jsonb end,
    'proofs', (select coalesce(jsonb_agg(q.data - array['img','by','okBy'] order by q.rev desc), '[]'::jsonb) from (select x.data, x.rev
      from public.app_records x where x.org_id = m.org_id and x.coll = 'proofs' and not x.deleted and x.data->>'pid' = m.pid
      order by x.rev desc limit 12) q),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.data->>'name', 'father', x.data->>'father')), '[]'::jsonb)
      from public.app_records x where x.org_id = m.org_id and x.coll = 'people' and not x.deleted and x.id <> m.pid
        and (x.data->>'father' = m.pid or x.id = d->>'father')),
    'charges', (select coalesce(jsonb_agg(x.data - array['img','by']), '[]'::jsonb) from public.app_records x
      where x.org_id = m.org_id and x.coll = 'charges' and not x.deleted and x.data->>'pid' = m.pid),
    'tx', (select coalesce(jsonb_agg(x.data - array['img','by','okBy']), '[]'::jsonb) from public.app_records x
      where x.org_id = m.org_id and x.coll = 'tx' and not x.deleted and x.data->>'pid' = m.pid
        and x.data->>'cat' in ('receipt','opening','payout') and coalesce(x.data->>'st','ok') <> 'rejected'),
    'leases', (select coalesce(jsonb_agg(x.data - array['img','by','note','notes']), '[]'::jsonb) from public.app_records x
      where x.org_id = m.org_id and x.coll = 'leases' and not x.deleted and x.data->>'pid' = m.pid),
    'books', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.data->>'name')), '[]'::jsonb) from public.app_records b
      where b.org_id = m.org_id and b.coll = 'books' and not b.deleted and exists (select 1 from public.app_records x
        where x.org_id = m.org_id and not x.deleted and x.coll in ('tx','charges') and x.data->>'pid' = m.pid and x.data->>'book' = b.id)));
end $$;

-- إشعار دفع يرفعه المشترك عن نفسه فقط. لا يغيّر رصيد الصندوق حتى يؤكده من يملك صلاحية «تأكيد الحوالات»
create or replace function public.app_proof(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.app_members := public.app_member(); r bigint; img text := p->>'img'; ok boolean;
begin
  perform 1 from public.app_orgs where id = m.org_id for update;
  if m.pid is null or m.k <> '' or not exists (select 1 from public.app_records x where x.org_id = m.org_id and x.coll = 'people'
      and x.id = m.pid and not x.deleted and jsonb_typeof(x.data->'fund') = 'object') then raise exception 'NO_FUND'; end if;
  ok := p->>'id' ~ '^pr_[a-z0-9]{8,40}$' and p->>'month' ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' and p->>'date' ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
    and coalesce(p->>'time','') ~ '^([0-9]{2}:[0-9]{2})?$' and p->>'acc' in ('cash','jawwal','palpay','bank') and jsonb_typeof(p->'amt') = 'number';
  if ok is not true then raise exception 'BAD_PROOF'; end if;
  if (p->>'amt')::numeric <= 0 or (p->>'amt')::numeric > 1000000 or length(coalesce(p->>'note','')) > 200
    or (img is not null and (length(img) > 1500000 or img !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')) then raise exception 'BAD_PROOF'; end if;
  -- إعادة الإرسال بعد انقطاع الإنترنت لا تكرر الإشعار
  if exists (select 1 from public.app_records x where x.org_id = m.org_id and x.coll = 'proofs' and x.id = p->>'id') then return; end if;
  if (select count(*) from public.app_records x where x.org_id = m.org_id and x.coll = 'proofs' and not x.deleted
      and x.data->>'pid' = m.pid and x.data->>'st' = 'pending') >= 5 then raise exception 'TOO_MANY'; end if;
  update public.app_orgs set rev = rev + 1 where id = m.org_id returning rev into r;
  insert into public.app_records(org_id, coll, id, data, rev, created_by, updated_by) values (m.org_id, 'proofs', p->>'id',
    jsonb_strip_nulls(jsonb_build_object('id', p->>'id', 'pid', m.pid, 'month', p->>'month', 'amt', round((p->>'amt')::numeric, 2), 'acc', p->>'acc',
      'note', coalesce(p->>'note',''), 'date', p->>'date', 'time', coalesce(p->>'time',''), 'st', 'pending', 'by', m.name, 'img', img)), r, auth.uid(), auth.uid());
end $$;

-- المنضم برمز العائلة لا يرى شيئاً حتى يعطيه المدير صلاحيات
create or replace function public.app_join(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  if auth.uid() is null then raise exception 'NO_AUTH'; end if;
  if exists (select 1 from public.app_members where user_id = auth.uid()) then raise exception 'ALREADY_MEMBER'; end if;
  if length(trim(p_name)) < 2 then raise exception 'BAD_NAME'; end if;
  select id into o from public.app_orgs where code = upper(trim(p_code));
  if o is null then raise exception 'BAD_CODE'; end if;
  insert into public.app_members(user_id, org_id, name) values (auth.uid(), o, left(trim(p_name),80));
  return public.app_me();
end $$;

create or replace function public.app_team() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.app_members := public.app_member();
begin
  if not m.admin then raise exception 'NOT_ADMIN'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', user_id, 'name', name, 'admin', admin,
    'active', active, 'perms', perms, 'pid', pid, 'k', k,
    'phone', (select split_part(u.email, '@', 1) from auth.users u where u.id = user_id and u.email like '%@phone.invalid')) order by created_at), '[]'::jsonb)
    from public.app_members where org_id = m.org_id);
end $$;

create or replace function public.app_team_set(p_user uuid, p_name text, p_admin boolean, p_active boolean, p_perms jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.app_members := public.app_member();
begin
  if not m.admin then raise exception 'NOT_ADMIN'; end if;
  perform 1 from public.app_orgs where id = m.org_id for update;
  update public.app_members set name = left(trim(p_name),80), admin = p_admin, active = p_active, perms = coalesce(p_perms,'{}'::jsonb)
    where user_id = p_user and org_id = m.org_id;
  if not exists (select 1 from public.app_members where org_id = m.org_id and admin and active) then
    raise exception 'LAST_ADMIN';
  end if;
end $$;

-- المدير يحذف حساب الدخول نهائياً. السجل والحركات تبقى، ولا يحذف المدير نفسه
create or replace function public.app_team_del(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.app_members := public.app_member();
begin
  if not m.admin then raise exception 'NOT_ADMIN'; end if;
  perform 1 from public.app_orgs where id = m.org_id for update;
  -- بعد القفل: قد يكون مدير آخر أوقف هذا المدير أو حذفه في نفس اللحظة
  m := public.app_member();
  if not m.admin then raise exception 'NOT_ADMIN'; end if;
  if p_user = auth.uid() then raise exception 'SELF'; end if;
  if not exists (select 1 from public.app_members where user_id = p_user and org_id = m.org_id) then raise exception 'NO_USER'; end if;
  delete from public.app_members where user_id = p_user and org_id = m.org_id;
  delete from auth.users where id = p_user;
end $$;

create or replace function public.app_code_reset() returns text
language plpgsql security definer set search_path = '' as $$
declare m public.app_members := public.app_member(); c text := public.app_newcode();
begin
  if not m.admin then raise exception 'NOT_ADMIN'; end if;
  update public.app_orgs set code = c where id = m.org_id;
  return c;
end $$;

-- ===== المزامنة =====
create or replace function public.app_pull(p_since bigint, p_limit int default 400) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.app_members := public.app_member(); h text[] := public.app_hidden(m); r jsonb; n int := least(greatest(p_limit,1),1000);
begin
  select coalesce(jsonb_agg(jsonb_build_object('c', coll, 'id', id, 'rev', rev, 'del', deleted,
      'd', case when deleted then null when coll = 'people' then data - h else data end) order by rev), '[]'::jsonb)
    into r
    from (select * from public.app_records x
          where x.org_id = m.org_id and x.rev > p_since and public.app_coll_ok(m, x.coll, x.data, false)
          order by x.rev limit n) q;
  return jsonb_build_object('rows', r, 'more', jsonb_array_length(r) = n, 'me', public.app_me());
end $$;

create or replace function public.app_push(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.app_members := public.app_member();
  h text[] := public.app_hidden(m);
  power boolean := public.app_can(m,'del') or public.app_can(m,'settings');
  conf boolean := public.app_can(m,'confirm');
  c jsonb; res jsonb := '[]'::jsonb; old public.app_records; has boolean; ok boolean; own boolean;
  v_coll text; v_id text; v_del boolean; d jsonb; r bigint; s bigint; k text;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 500 then raise exception 'BAD_BATCH'; end if;
  -- قفل صف العائلة يجعل أرقام التغييرات والسندات متسلسلة بلا فجوات في القراءة
  perform 1 from public.app_orgs where id = m.org_id for update;
  for c in select value from jsonb_array_elements(p) loop
    v_coll := c->>'c'; v_id := c->>'id'; v_del := coalesce((c->>'del')::boolean, false); d := c->'d';
    select * into old from public.app_records where org_id = m.org_id and coll = v_coll and id = v_id;
    has := found;

    if has and v_coll = 'log' then
      res := res || jsonb_build_object('c',v_coll,'id',v_id,'s','ok','rev',old.rev); continue;
    end if;
    if has and old.rev <> coalesce((c->>'base')::bigint, 0) then
      res := res || jsonb_build_object('c',v_coll,'id',v_id,'s','conflict'); continue;
    end if;
    if v_del and (not has or old.deleted) then
      res := res || jsonb_build_object('c',v_coll,'id',v_id,'s','ok','rev',coalesce(old.rev,0)); continue;
    end if;

    -- صحة البيانات
    ok := v_id is not null and v_id ~ '^[^<>"''&]{1,150}$';
    if ok and not v_del then
      ok := jsonb_typeof(d) = 'object' and (not (d ? 'amt') or jsonb_typeof(d->'amt') = 'number');
      if ok then
        foreach k in array array['id','date','time','img','pid','ref','month','lid','bid','start','ended','cyc','aid','rd','rt'] loop
          if d->>k ~ '[<>"]' then ok := false; end if;
        end loop;
      end if;
      if ok and v_coll in ('tx','charges','sales','buys','proofs') then ok := (d->>'date') is not null and (d ? 'amt'); end if;
      if ok and v_coll = 'aidr' then ok := coalesce(d->>'aid','') <> '' and coalesce(d->>'pid','') <> '' and coalesce(d->>'st','') in ('wait','ok'); end if;
    end if;

    -- الصلاحيات
    if ok then
      own := has and old.created_by = auth.uid() and old.created_at > now() - interval '10 minutes';
      ok := (not has or public.app_coll_ok(m, v_coll, old.data, true))
        and (v_del or public.app_coll_ok(m, v_coll, d, true));
      if v_coll = 'settings' then ok := ok and v_id = 'main' and not v_del;
      elsif v_coll = 'log' then ok := ok and not v_del;
      elsif has and v_coll in ('tx','charges','sales','buys','proofs') then
        ok := ok and (power or own
          or (v_coll = 'tx' and old.data->>'cat' = 'opening' and (v_del or d->>'cat' = 'opening'))
          or (v_coll = 'charges' and old.data->>'kind' = 'opening' and (v_del or d->>'kind' = 'opening'))
          or (v_coll = 'charges' and not v_del and old.data->>'kind' = 'reading'
              and (old.data - array['loss','lossAmt','cyc','amt']) = (d - array['loss','lossAmt','cyc','amt']))
          -- المحاسب: يغيّر حالة الحوالة فقط، أو يحوّل بيعة لم تصل حوالتها إلى دين
          or (conf and not v_del and v_coll = 'tx'
              and (old.data - array['st','okBy','no']) = (d - array['st','okBy','no']))
          or (conf and not v_del and v_coll = 'proofs'
              and (old.data - array['st','okBy','img']) = (d - array['st','okBy','img']))
          or (conf and not v_del and v_coll = 'sales' and 'debt' in (d->>'pay', old.data->>'pay')
              and (old.data - array['pay','pid']) = (d - array['pay','pid'])));
      -- المساعدة المستلمة لا يغيّرها أو يحذفها إلا من يملك التعديل والحذف، أو من سلّمها خلال 10 دقائق
      elsif has and v_coll = 'aidr' then
        ok := ok and (power or old.deleted or old.data->>'st' <> 'ok'
          or (old.updated_by = auth.uid() and old.updated_at > now() - interval '10 minutes'));
      elsif v_del and v_coll <> 'templates' then ok := ok and (power or own);
      end if;
      -- تأكيد وصول الحوالة لمن يملك صلاحيته فقط، حتى لو كان يملك التعديل والحذف
      if ok and v_coll = 'tx' and not v_del and not conf then
        if has then
          ok := coalesce(old.data->>'st','ok') = coalesce(d->>'st','ok');
        elsif coalesce(d->>'st','ok') = 'ok' and d->>'dir' = 'in' and d->>'cat' in ('sale','receipt')
              and coalesce(d->>'acc','cash') not in ('cash','none') then
          ok := public.app_can(m,'settings');
        end if;
      end if;
      -- لا يُحذف شخص عليه حركات سجلها جهاز آخر
      if ok and v_del and v_coll = 'people' then
        ok := not exists (select 1 from public.app_records x where x.org_id = m.org_id and not x.deleted
          and x.data->>'pid' = v_id and (x.coll in ('tx','charges','sales','buys','leases') or (x.coll = 'aidr' and x.data->>'st' = 'ok')));
      end if;
    end if;
    if ok is not true then
      res := res || jsonb_build_object('c',v_coll,'id',v_id,'s','denied'); continue;
    end if;

    if v_del then d := old.data;
    else
      if v_coll = 'people' and cardinality(h) > 0 then
        d := case when has then old.data || (d - h) else d - h end;
      elsif v_coll = 'log' then d := d || jsonb_build_object('by', m.name);
      elsif v_coll = 'tx' and has and old.data ? 'no' then d := d || jsonb_build_object('no', old.data->'no');
      elsif v_coll = 'tx' and d ? 'no' then
        select seq into s from public.app_orgs where id = m.org_id;
        if m.admin and jsonb_typeof(d->'no') = 'number' and (d->>'no')::numeric > s and (d->>'no')::numeric < 1000000000 then
          s := (d->>'no')::numeric::bigint;
        else s := s + 1; d := d || jsonb_build_object('no', s); end if;
        update public.app_orgs set seq = s where id = m.org_id;
      end if;
    end if;

    -- حركة على شخص حذفه جهاز آخر: يرجع الشخص حتى لا يختفي المبلغ
    if not v_del and v_coll in ('tx','charges','sales','buys','leases','aidr') and exists (select 1 from public.app_records x
        where x.org_id = m.org_id and x.coll = 'people' and x.id = d->>'pid' and x.deleted) then
      update public.app_orgs set rev = rev + 1 where id = m.org_id returning rev into r;
      update public.app_records x set deleted = false, rev = r, updated_at = now()
        where x.org_id = m.org_id and x.coll = 'people' and x.id = d->>'pid';
    end if;

    update public.app_orgs set rev = rev + 1 where id = m.org_id returning rev into r;
    insert into public.app_records(org_id, coll, id, data, rev, deleted, created_by, updated_by)
      values (m.org_id, v_coll, v_id, d, r, v_del, auth.uid(), auth.uid())
      on conflict (org_id, coll, id) do update set data = excluded.data, rev = excluded.rev,
        deleted = excluded.deleted, updated_by = excluded.updated_by, updated_at = now();
    res := res || jsonb_build_object('c',v_coll,'id',v_id,'s','ok','rev',r);
  end loop;
  return res;
end $$;

-- ===== من يستطيع استدعاء ماذا =====
revoke execute on function
  public.app_can(public.app_members, text), public.app_coll_ok(public.app_members, text, jsonb, boolean),
  public.app_hidden(public.app_members), public.app_member(), public.app_newcode(), public.app_me(),
  public.app_create(text, text), public.app_join(text, text), public.app_team(),
  public.app_team_set(uuid, text, boolean, boolean, jsonb), public.app_code_reset(),
  public.app_pull(bigint, int), public.app_push(jsonb), public.app_any(public.app_members),
  public.app_who(uuid, text, text), public.app_account(text, text, text, text, uuid), public.app_mine(), public.app_proof(jsonb), public.app_team_del(uuid)
  from public, anon, authenticated;
grant execute on function public.app_me(), public.app_create(text, text), public.app_join(text, text),
  public.app_team(), public.app_team_set(uuid, text, boolean, boolean, jsonb), public.app_code_reset(),
  public.app_pull(bigint, int), public.app_push(jsonb), public.app_account(text, text, text, text, uuid),
  public.app_mine(), public.app_proof(jsonb), public.app_team_del(uuid) to authenticated;
