-- Private one-to-one messaging for accepted Contacts connections.
-- Apply after the initial Netherworld schema. No existing relationship data is changed.

begin;

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  message_type text not null default 'TEXT'
    check (message_type in ('TEXT','IMAGE','VIDEO','VOICE','FILE')),
  body text,
  attachment_path text,
  attachment_name text,
  attachment_mime_type text,
  attachment_size_bytes bigint,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id),
  check (body is null or char_length(body) <= 4000),
  check (
    (message_type = 'TEXT' and body is not null and char_length(btrim(body)) between 1 and 4000
      and attachment_path is null and attachment_mime_type is null and attachment_size_bytes is null)
    or
    (message_type <> 'TEXT' and attachment_path is not null
      and attachment_mime_type is not null
      and attachment_size_bytes is not null
      and attachment_size_bytes between 1 and 20971520
      and (
        (message_type = 'IMAGE' and attachment_mime_type in ('image/jpeg','image/png','image/webp','image/gif'))
        or (message_type = 'VIDEO' and attachment_mime_type in ('video/mp4','video/webm'))
        or (message_type = 'VOICE' and attachment_mime_type in ('audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav'))
        or (message_type = 'FILE' and attachment_mime_type in ('application/pdf','text/plain'))
      ))
  ),
  check (attachment_path is null or char_length(attachment_path) <= 512),
  check (attachment_name is null or char_length(attachment_name) <= 255)
);

create index if not exists contact_messages_pair_created_idx
  on public.contact_messages (sender_id, recipient_id, created_at desc);
create index if not exists contact_messages_recipient_created_idx
  on public.contact_messages (recipient_id, created_at desc);
create index if not exists contact_messages_unread_idx
  on public.contact_messages (recipient_id, read_at, created_at desc)
  where read_at is null;

alter table public.contact_messages enable row level security;

drop policy if exists contact_messages_participant_read on public.contact_messages;
create policy contact_messages_participant_read on public.contact_messages
for select to authenticated
using (
  (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
  and (select private.is_active_member())
  and exists (
    select 1 from public.family_connections fc
    where fc.status = 'ACCEPTED'
      and (
        (fc.requester_id = contact_messages.sender_id and fc.target_member_id = contact_messages.recipient_id)
        or
        (fc.requester_id = contact_messages.recipient_id and fc.target_member_id = contact_messages.sender_id)
      )
  )
);

drop policy if exists contact_messages_participant_insert on public.contact_messages;
create policy contact_messages_participant_insert on public.contact_messages
for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and sender_id <> recipient_id
  and (attachment_path is null or (storage.foldername(attachment_path))[1] = (select auth.uid()::text))
  and (select private.is_active_member())
  and exists (
    select 1 from public.family_connections fc
    where fc.status = 'ACCEPTED'
      and (
        (fc.requester_id = sender_id and fc.target_member_id = recipient_id)
        or
        (fc.requester_id = recipient_id and fc.target_member_id = sender_id)
      )
  )
);

drop policy if exists contact_messages_recipient_mark_read on public.contact_messages;
create policy contact_messages_recipient_mark_read on public.contact_messages
for update to authenticated
using (
  recipient_id = (select auth.uid())
  and (select private.is_active_member())
  and exists (
    select 1 from public.family_connections fc
    where fc.status = 'ACCEPTED'
      and (
        (fc.requester_id = contact_messages.sender_id and fc.target_member_id = contact_messages.recipient_id)
        or
        (fc.requester_id = contact_messages.recipient_id and fc.target_member_id = contact_messages.sender_id)
      )
  )
)
with check (
  recipient_id = (select auth.uid())
  and (select private.is_active_member())
  and exists (
    select 1 from public.family_connections fc
    where fc.status = 'ACCEPTED'
      and (
        (fc.requester_id = contact_messages.sender_id and fc.target_member_id = contact_messages.recipient_id)
        or
        (fc.requester_id = contact_messages.recipient_id and fc.target_member_id = contact_messages.sender_id)
      )
  )
);

grant select, insert on public.contact_messages to authenticated;
grant update (read_at) on public.contact_messages to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'contact-media',
  'contact-media',
  false,
  20971520,
  array[
    'image/jpeg','image/png','image/webp','image/gif',
    'video/mp4','video/webm',
    'audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav',
    'application/pdf','text/plain'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists contact_media_member_upload on storage.objects;
create policy contact_media_member_upload on storage.objects
for insert to authenticated
with check (
  bucket_id = 'contact-media'
  and owner_id = (select auth.uid()::text)
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and (select private.is_active_member())
);

drop policy if exists contact_media_cleanup_unlinked_upload on storage.objects;
create policy contact_media_cleanup_unlinked_upload on storage.objects
for delete to authenticated
using (
  bucket_id = 'contact-media'
  and owner_id = (select auth.uid()::text)
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and (select private.is_active_member())
  and not exists (
    select 1 from public.contact_messages cm
    where cm.attachment_path = storage.objects.name
  )
);

drop policy if exists contact_media_participant_read on storage.objects;
create policy contact_media_participant_read on storage.objects
for select to authenticated
using (
  bucket_id = 'contact-media'
  and (select private.is_active_member())
  and exists (
    select 1 from public.contact_messages cm
    join public.family_connections fc
      on fc.status = 'ACCEPTED'
      and (
        (fc.requester_id = cm.sender_id and fc.target_member_id = cm.recipient_id)
        or
        (fc.requester_id = cm.recipient_id and fc.target_member_id = cm.sender_id)
      )
    where cm.attachment_path = storage.objects.name
      and (cm.sender_id = (select auth.uid()) or cm.recipient_id = (select auth.uid()))
  )
);

do $publication$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'contact_messages'
     ) then
    alter publication supabase_realtime add table public.contact_messages;
  end if;
end;
$publication$;

commit;
