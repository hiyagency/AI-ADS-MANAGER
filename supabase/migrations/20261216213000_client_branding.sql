create table public.client_branding (
 client_id uuid primary key references public.clients(id) on delete cascade,
 colour text check (colour ~ '^#[a-fA-F0-9]{6}$'),
 logo text check (length(logo) <= 1600000 and logo like 'data:image/png;base64,%')
);
alter table public.client_branding enable row level security;
revoke all on public.client_branding from public, anon, authenticated;
grant select,insert,update on public.client_branding to service_role;

