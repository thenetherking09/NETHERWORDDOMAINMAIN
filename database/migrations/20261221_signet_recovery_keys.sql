-- Signet recovery-key storage and privilege hardening.
-- Safe to run on an existing installation; does not modify member records.

begin;

alter table public.profiles
  add column if not exists recovery_key_hash text;

comment on column public.profiles.recovery_key_hash is
  'Server-only SHA-256 digest of the member recovery key. Never expose to anon or authenticated clients.';

-- A table-level SELECT grant overrides a column-level revoke. Remove it,
-- then grant only the profile fields required by the public/member UI.
revoke select on table public.profiles from anon, authenticated;

grant select (
  id,
  display_name,
  signet,
  bio,
  avatar_asset_id,
  visibility_state,
  account_status,
  joined_at,
  updated_at
) on table public.profiles to anon, authenticated;

commit;
