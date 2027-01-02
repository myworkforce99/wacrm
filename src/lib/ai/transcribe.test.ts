import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadTrustedAudioBuffer } from './transcribe';

describe('loadTrustedAudioBuffer SSRF guards', () => {
  const dummyDb = {} as SupabaseClient;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://proj123.supabase.co';
  });

  it('rejects arbitrary external URLs', async () => {
    await expect(
      loadTrustedAudioBuffer({
        db: dummyDb,
        accountId: 'acc-1',
        mediaUrl: 'https://evil.example.com/audio.ogg',
      })
    ).rejects.toMatchObject({ code: 'untrusted_media_host', status: 400 });
  });

  it('rejects non-https external URLs and path-traversal media IDs', async () => {
    await expect(
      loadTrustedAudioBuffer({
        db: dummyDb,
        accountId: 'acc-1',
        mediaUrl: 'http://127.0.0.1:8080/internal',
      })
    ).rejects.toMatchObject({ code: 'untrusted_media_host', status: 400 });

    await expect(
      loadTrustedAudioBuffer({
        db: dummyDb,
        accountId: 'acc-1',
        mediaUrl: '/api/whatsapp/media/../../etc/passwd',
      })
    ).rejects.toMatchObject({ code: 'invalid_media_url', status: 400 });
  });

  it('allows public URLs matching NEXT_PUBLIC_SUPABASE_URL hostname', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        headers: new Headers({ 'content-type': 'audio/ogg; codecs=opus' }),
        arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
      })
    );

    const out = await loadTrustedAudioBuffer({
      db: dummyDb,
      accountId: 'acc-1',
      mediaUrl:
        'https://proj123.supabase.co/storage/v1/object/public/chat-media/a.ogg',
    });

    expect(out.mimeType).toBe('audio/ogg');
    expect(out.buffer.byteLength).toBe(4);
  });
});
