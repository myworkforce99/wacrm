import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { publishInstagramPost, publishFacebookPost } from './meta-api';

describe('meta-api', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('publishInstagramPost', () => {
    it('successfully creates container, waits for FINISHED status, and publishes media', async () => {
      const mockFetch = vi
        .fn()
        // Container creation
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'container_123' }),
        })
        // Container status check (IN_PROGRESS -> FINISHED)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status_code: 'IN_PROGRESS' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status_code: 'FINISHED' }),
        })
        // Media publish
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'media_post_456' }),
        });
      global.fetch = mockFetch;

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/photo.jpg',
        caption: 'Luxury Villa in Goa',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(true);
      expect(res.platform_post_id).toBe('media_post_456');
      expect(mockFetch).toHaveBeenCalledTimes(4);
    });

    it('returns error when container creation fails', async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: { message: 'Invalid aspect ratio' },
        }),
      });

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/photo.jpg',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('Invalid aspect ratio');
    });

    it('returns error when container processing reports ERROR', async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'container_123' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            status_code: 'ERROR',
            status: 'Error: Invalid image format',
          }),
        });

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/photo.jpg',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('Error: Invalid image format');
    });

    it('retries media publish on transient error 9007 and succeeds', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'container_123' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status_code: 'FINISHED' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          json: async () => ({
            error: { code: 9007, message: 'Media ID is not available' },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'media_post_789' }),
        });
      global.fetch = mockFetch;

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/photo.jpg',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(true);
      expect(res.platform_post_id).toBe('media_post_789');
      expect(mockFetch).toHaveBeenCalledTimes(4);
    });

    it('returns error when media publish fails with non-transient error', async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'container_123' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status_code: 'FINISHED' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          json: async () => ({
            error: { message: 'Permission denied' },
          }),
        });

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/photo.jpg',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('Permission denied');
    });

    it('appends JPEG guidance when persistent 9007 occurs on a .png image URL', async () => {
      const retryError = {
        ok: false,
        json: async () => ({
          error: {
            code: 9007,
            message: 'The media is not ready to be published.',
          },
        }),
      };
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'container_png' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status_code: 'FINISHED' }),
        })
        .mockResolvedValueOnce(retryError)
        .mockResolvedValueOnce(retryError)
        .mockResolvedValueOnce(retryError)
        .mockResolvedValueOnce(retryError);

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/photo.png',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('Instagram requires JPEG images');
    });

    it('handles network exceptions gracefully', async () => {
      global.fetch = vi
        .fn()
        .mockRejectedValueOnce(new Error('Connection timed out'));

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/photo.jpg',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('Connection timed out');
    });

    it('rejects non-HTTPS media URLs before calling Meta', async () => {
      const fetchSpy = vi.fn();
      global.fetch = fetchSpy;

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'http://localhost:3000/test.jpg',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('HTTPS');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('surfaces Meta error_user_msg when present', async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: {
            message: 'Invalid parameter',
            error_user_msg:
              'The submitted image aspect ratio is not supported.',
          },
        }),
      });

      const res = await publishInstagramPost({
        igUserId: 'ig_user_1',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/photo.jpg',
        pollIntervalMs: 0,
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe(
        'The submitted image aspect ratio is not supported.'
      );
    });
  });

  describe('publishFacebookPost', () => {
    it('successfully publishes photo post', async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({ post_id: 'fb_post_789' }),
      });

      const res = await publishFacebookPost({
        pageId: 'page_123',
        accessToken: 'valid_page_token',
        imageUrl: 'https://example.com/property.jpg',
        caption: 'New launch announcement',
      });

      expect(res.success).toBe(true);
      expect(res.platform_post_id).toBe('fb_post_789');
    });

    it('handles failure from Facebook Graph API', async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: { message: 'Permissions error' },
        }),
      });

      const res = await publishFacebookPost({
        pageId: 'page_123',
        accessToken: 'invalid_token',
        imageUrl: 'https://example.com/property.jpg',
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('Permissions error');
    });

    it('tags Meta OAuth #190 errors with isAuthError=true', async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          error: { code: 190, message: 'Invalid OAuth access token data.' },
        }),
      });

      const res = await publishFacebookPost({
        pageId: 'page_123',
        accessToken: 'expired_token',
        imageUrl: 'https://example.com/property.jpg',
      });

      expect(res.success).toBe(false);
      expect(res.errorCode).toBe(190);
      expect(res.isAuthError).toBe(true);
    });

    it('handles network exceptions gracefully', async () => {
      global.fetch = vi
        .fn()
        .mockRejectedValueOnce(new Error('DNS resolution failed'));

      const res = await publishFacebookPost({
        pageId: 'page_123',
        accessToken: 'valid_token',
        imageUrl: 'https://example.com/property.jpg',
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('DNS resolution failed');
    });
  });
});
