-- Run in the Supabase SQL Editor only if the earlier contact-number uniqueness migration was applied.
-- Removes that contact constraint and its public email-check functions.
drop index if exists public.profiles_contact_digits_unique;
drop function if exists public.check_registration_info(text, text);
drop function if exists public.check_registration_email(text);
