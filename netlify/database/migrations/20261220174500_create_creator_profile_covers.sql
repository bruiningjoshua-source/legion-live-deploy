create table public.creator_profile_covers (
  creator_id uuid primary key,
  cover_id uuid not null,
  blob_scope text not null check (char_length(blob_scope) between 1 and 128)
);
