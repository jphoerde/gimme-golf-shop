-- Migração 005: is_admin() só é usada dentro de triggers SECURITY DEFINER;
-- não precisa ser chamável pela API (alerta do Supabase advisor).
revoke execute on function public.is_admin() from anon, authenticated;
