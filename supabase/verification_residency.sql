-- Adds conditional proof-of-residency review to account verification.
alter table public.profiles add column if not exists proof_path text;
alter table public.profiles add column if not exists id_address_matches boolean;

drop function if exists public.submit_id(text);
create or replace function public.submit_id(p_path text, p_proof_path text, p_address_on_id boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  own_prefix text := auth.uid()::text || '/';
begin
  if auth.uid() is null or p_address_on_id is null then
    raise exception 'Sign in and confirm whether the ID shows your current address.';
  end if;
  if p_path is null or left(p_path, length(own_prefix)) <> own_prefix then
    raise exception 'Invalid ID file.';
  end if;
  if p_proof_path is not null and left(p_proof_path, length(own_prefix)) <> own_prefix then
    raise exception 'Invalid proof of address file.';
  end if;
  if not p_address_on_id and p_proof_path is null then
    raise exception 'Proof of address is required when the ID does not show your current address.';
  end if;

  update public.profiles
     set id_path = p_path,
         proof_path = p_proof_path,
         id_address_matches = p_address_on_id,
         status = 'pending',
         reject_reason = null
   where id = auth.uid() and status in ('pending', 'rejected');

  if not found then raise exception 'This account is not waiting for ID review.'; end if;
end $$;

revoke all on function public.submit_id(text, text, boolean) from public, anon;
grant execute on function public.submit_id(text, text, boolean) to authenticated;
