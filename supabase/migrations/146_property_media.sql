-- ============================================================
-- 146_property_media.sql
--
-- Adds structured image and PDF attachment columns to `properties`
-- plus a dedicated public `property-media` Supabase Storage bucket so
-- teams can keep property photos, floor plans, and developer brochure
-- PDFs organized on each listing and share them directly in WhatsApp.
--
-- Bucket access mirrors Migration 130 (`properties_admin_manage_only`):
--   - SELECT: public (required so Meta Cloud API can fetch media URLs)
--   - INSERT / UPDATE / DELETE: account admin/owner only, scoped to
--     `account-<account_id>/...` as the first path segment.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1. Columns on public.properties
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS documents jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2. Storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'property-media',
  'property-media',
  TRUE,
  16777216, -- 16 MB
  ARRAY[
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Storage RLS policies (drop-then-create for idempotency)
DROP POLICY IF EXISTS "Property media is publicly readable" ON storage.objects;
CREATE POLICY "Property media is publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'property-media');

DROP POLICY IF EXISTS "Admins can upload property media" ON storage.objects;
CREATE POLICY "Admins can upload property media"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'property-media'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.account_role IN ('owner', 'admin')
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Admins can update property media" ON storage.objects;
CREATE POLICY "Admins can update property media"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'property-media'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.account_role IN ('owner', 'admin')
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Admins can delete property media" ON storage.objects;
CREATE POLICY "Admins can delete property media"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'property-media'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.account_role IN ('owner', 'admin')
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );

