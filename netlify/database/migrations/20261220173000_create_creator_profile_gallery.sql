create table public.creator_profile_gallery (
  creator_id uuid primary key,
  cover_style text not null default 'original'
    check (cover_style in ('original', 'ember', 'midnight', 'laurel')),
  photos jsonb not null default '[]'::jsonb
    check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 20)
);
