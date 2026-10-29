import imageCompression from 'browser-image-compression';
import { createClient } from '@/lib/supabase/client';

/**
 * Shared media-upload helper for Supabase Storage buckets that use the
 * account-scoped path convention introduced in migration 020
 * (`flow-media`) and reused by migration 023 (`chat-media`):
 *
 *   <bucket>/account-<account_id>/<timestamp>-<basename>.<ext>
 *
 * The first path segment (`account-<uuid>`) is what the bucket's RLS
 * write policies match on, so every caller MUST go through here rather
 * than hand-rolling a path — a mismatched segment is silently rejected
 * by RLS. Both the Flows builder (`node-config-form`) and the inbox
 * composer call this so the logic lives in exactly one place.
 */

/** 16 MB — matches the `file_size_limit` on both buckets (migrations 016/020/023). */
export const MEDIA_MAX_BYTES = 16 * 1024 * 1024;

/**
 * Per-kind upload ceilings that mirror Meta's WhatsApp Cloud API caps so
 * a file that the bucket would accept (≤16 MB) but Meta would reject is
 * caught client-side BEFORE upload — otherwise it lands in storage as an
 * orphan and the send fails with a confusing 400. Images are Meta's
 * tightest cap at 5 MB; documents are held at the 16 MB bucket limit
 * (Meta allows 100 MB, but the bucket — and shared-hosting upload UX —
 * caps lower).
 */
export const MEDIA_MAX_BYTES_BY_KIND = {
  image: 5 * 1024 * 1024,
  video: 16 * 1024 * 1024,
  audio: 16 * 1024 * 1024,
  document: 16 * 1024 * 1024,
} as const;

/**
 * Build the account-scoped object path for an upload. Pure + exported so
 * it can be unit-tested without a Supabase client.
 *
 * - `basename` is stripped of its extension, lower-cased non-safe chars
 *   are collapsed to `_`, and it's capped at 40 chars (falls back to
 *   "file" when empty).
 * - The timestamp + the original name keep collisions between two
 *   concurrent uploads astronomically unlikely.
 *
 * `now = null` omits the timestamp prefix entirely. That's for callers
 * whose name is already unique AND who need the path to be *stable*
 * across repeated calls — the inbound mirror (`@/lib/whatsapp/
 * mirror-inbound-media`) keys on Meta's media id so a redelivered
 * webhook rewrites one object instead of orphaning a second copy.
 *
 * `subfolder` inserts one level below `account-<id>`. The bucket's RLS
 * write policies only match the FIRST path segment (migrations 020/023),
 * so nesting below it is free.
 */
export function buildMediaPath(
  accountId: string,
  fileName: string,
  now: number | null = Date.now(),
  subfolder?: string
): string {
  // Only treat the trailing segment as an extension when there's a real
  // one — a bare name like "README" has no extension and falls back to
  // "bin" rather than becoming "readme".
  const hasExt = /\.[^.]+$/.test(fileName);
  const ext = hasExt ? fileName.split('.').pop()!.toLowerCase() : 'bin';
  const safeBase =
    fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 40) || 'file';
  const dir = subfolder
    ? `account-${accountId}/${subfolder}`
    : `account-${accountId}`;
  const stamp = now === null ? '' : `${now}-`;
  return `${dir}/${stamp}${safeBase}.${ext}`;
}

export interface UploadAccountMediaResult {
  /** Public URL Meta can fetch at send time. */
  publicUrl: string;
  /** Storage object path (account-scoped). */
  path: string;
}

/**
 * Client-side image compression to prevent upload failures on large camera photos
 * (> 5MB) while avoiding artifacts on SVGs, GIFs, and small images.
 */
export async function compressImageIfNeeded(file: File): Promise<File> {
  // Guard against SSR / non-browser environments
  if (typeof window === 'undefined') {
    return file;
  }

  // Only compress raster images; skip SVGs, GIFs, and non-image files
  if (
    !file.type.startsWith('image/') ||
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif'
  ) {
    return file;
  }

  // If already under 1.5MB, no compression needed
  if (file.size <= 1.5 * 1024 * 1024) {
    return file;
  }

  try {
    const options = {
      maxSizeMB: 1.5,
      maxWidthOrHeight: 1920,
      useWebWorker: typeof Worker !== 'undefined',
      fileType: file.type,
    };
    const compressed = await imageCompression(file, options);
    return new File([compressed], file.name, { type: file.type });
  } catch (err) {
    console.warn(
      '[upload-media] Client compression failed, using original file:',
      err
    );
    return file;
  }
}

/**
 * Upload a file to an account-scoped Storage bucket and return its public
 * URL. Throws with a user-facing message on auth / account-resolution /
 * upload failure — callers surface it via a toast.
 *
 * Size validation is the caller's responsibility (limits can differ per
 * feature); `MEDIA_MAX_BYTES` is exported for the common case.
 */
export async function uploadAccountMedia(
  bucket: string,
  file: File
): Promise<UploadAccountMediaResult> {
  const processedFile = await compressImageIfNeeded(file);
  const supabase = createClient();

  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser();
  if (userErr || !user) {
    throw new Error('Not signed in.');
  }

  // Resolve account_id so the path is account-scoped (matches the
  // bucket's RLS write policy from migration 020/023). User-scoped
  // paths would be rejected.
  const { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select('account_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (profileErr || !profile?.account_id) {
    throw new Error('Could not resolve your account.');
  }

  const path = buildMediaPath(profile.account_id as string, processedFile.name);
  const { error: upErr } = await supabase.storage
    .from(bucket)
    .upload(path, processedFile, {
      cacheControl: '3600',
      upsert: false,
      contentType: processedFile.type,
    });
  if (upErr) throw new Error(upErr.message);

  const {
    data: { publicUrl },
  } = supabase.storage.from(bucket).getPublicUrl(path);

  return { publicUrl, path };
}

/**
 * Delete a previously-uploaded object. Used to GC media that was staged
 * (uploaded) but never sent — a cancelled draft or a failed Meta send —
 * so abandoned attachments don't accumulate in the public bucket. The
 * DELETE is gated by the same account-scoped RLS policy as the upload,
 * so a caller can only remove objects under their own account folder.
 *
 * Best-effort: callers fire-and-forget and swallow errors (a missed
 * delete is a storage nit, not something to surface to the user).
 */
export async function deleteAccountMedia(
  bucket: string,
  path: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw new Error(error.message);
}

/**
 * Extract storage object path from a Supabase public media URL.
 * e.g. "https://xyz.supabase.co/storage/v1/object/public/chat-media/account-123/file.jpg"
 * -> "account-123/file.jpg"
 */
export function extractStoragePath(
  mediaUrl: string,
  bucket = 'chat-media'
): string | null {
  try {
    const url = new URL(mediaUrl);
    const marker = `/${bucket}/`;
    const idx = url.pathname.indexOf(marker);
    if (idx !== -1) {
      return decodeURIComponent(url.pathname.substring(idx + marker.length));
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Clean up all media files associated with one or more contacts from Supabase Storage.
 * Best-effort: queries associated messages, extracts storage paths, and removes objects.
 */
export async function cleanContactMedia(
  supabase: ReturnType<typeof createClient>,
  contactIds: string | string[],
  bucket = 'chat-media'
): Promise<number> {
  try {
    const ids = Array.isArray(contactIds) ? contactIds : [contactIds];
    if (ids.length === 0) return 0;

    // 1. Find conversations for the contact(s)
    const { data: convs } = await supabase
      .from('conversations')
      .select('id')
      .in('contact_id', ids);

    const convIds = (convs?.map((c) => c.id).filter(Boolean) ?? []) as string[];
    if (convIds.length === 0) return 0;

    // 2. Find messages with media_url
    const { data: msgs } = await supabase
      .from('messages')
      .select('media_url')
      .in('conversation_id', convIds)
      .not('media_url', 'is', null);

    const paths = (msgs ?? [])
      .map((m) =>
        m.media_url ? extractStoragePath(m.media_url, bucket) : null
      )
      .filter((p): p is string => Boolean(p && p.length > 0));

    if (paths.length === 0) return 0;

    // 3. Remove files in batches of 100
    const CHUNK_SIZE = 100;
    for (let i = 0; i < paths.length; i += CHUNK_SIZE) {
      const slice = paths.slice(i, i + CHUNK_SIZE);
      await supabase.storage.from(bucket).remove(slice);
    }

    return paths.length;
  } catch (err) {
    console.warn('[cleanContactMedia] Non-fatal cleanup error:', err);
    return 0;
  }
}
