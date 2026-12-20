-- Enforce one unique Signet name per member identity, case-insensitively.
-- Existing duplicates must be resolved before applying this migration.

begin;
create unique index if not exists profiles_signet_lower_uidx
  on public.profiles (lower(signet))
  where signet is not null;
commit;
