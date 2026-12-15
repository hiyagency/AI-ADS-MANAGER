alter table public.profiles add column username text unique check (username ~ '^[a-z0-9][a-z0-9_.-]{2,39}$');
update public.profiles set username=lower(split_part(email,'@',1)) where email is not null;
