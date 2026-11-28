-- Migração 002: Supabase Storage para fotos dos anúncios

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-photos',
  'product-photos',
  true,
  5242880, -- 5 MB por foto
  array['image/jpeg','image/png','image/webp','image/gif']
)
on conflict (id) do nothing;

-- Leitura pública: qualquer um vê as fotos
create policy "product_photos_public_read"
  on storage.objects for select
  using (bucket_id = 'product-photos');

-- Upload: só usuário autenticado, na pasta dele
create policy "product_photos_auth_insert"
  on storage.objects for insert
  with check (
    bucket_id = 'product-photos'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Deletar: só o dono da pasta
create policy "product_photos_owner_delete"
  on storage.objects for delete
  using (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
