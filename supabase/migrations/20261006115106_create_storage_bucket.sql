/*
# Create storage bucket for chat media

1. Purpose
   Create a public storage bucket 'chat-media' for storing images and files shared in messages.

2. Changes
   - Insert a row into storage.buckets for 'chat-media' (public = true so files are readable by anyone with the URL).
   - Create storage policies allowing authenticated users to upload to the bucket and everyone to read.
*/

INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-media', 'chat-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "chat_media_read_all" ON storage.objects;
CREATE POLICY "chat_media_read_all" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'chat-media');

DROP POLICY IF EXISTS "chat_media_upload_auth" ON storage.objects;
CREATE POLICY "chat_media_upload_auth" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-media');

DROP POLICY IF EXISTS "chat_media_update_own" ON storage.objects;
CREATE POLICY "chat_media_update_own" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'chat-media' AND owner = auth.uid())
  WITH CHECK (bucket_id = 'chat-media' AND owner = auth.uid());

DROP POLICY IF EXISTS "chat_media_delete_own" ON storage.objects;
CREATE POLICY "chat_media_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'chat-media' AND owner = auth.uid());
