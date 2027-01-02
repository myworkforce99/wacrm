import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildConversationContext } from './context';

/** Minimal fake matching the query chain in buildConversationContext:
 *  from().select().eq().eq().order().limit() → { data, error }. */
function fakeDb(rows: unknown[]): SupabaseClient {
  const chain = {
    from: () => chain,
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => Promise.resolve({ data: rows, error: null }),
  };
  return chain as unknown as SupabaseClient;
}

describe('buildConversationContext', () => {
  it('maps sender_type to role and returns chronological order', async () => {
    // DB returns newest-first (created_at DESC); the fn reverses it.
    const rows = [
      { sender_type: 'customer', content_text: 'third' },
      { sender_type: 'agent', content_text: 'second' },
      { sender_type: 'customer', content_text: 'first' },
    ];
    const out = await buildConversationContext(fakeDb(rows), 'conv-1');
    expect(out).toEqual([
      { role: 'user', content: 'first' },
      { role: 'assistant', content: 'second' },
      { role: 'user', content: 'third' },
    ]);
  });

  it('treats bot messages as assistant', async () => {
    const out = await buildConversationContext(
      fakeDb([{ sender_type: 'bot', content_text: 'auto reply' }]),
      'conv-1'
    );
    expect(out).toEqual([{ role: 'assistant', content: 'auto reply' }]);
  });

  it('drops empty / whitespace-only messages and includes transcribed audio', async () => {
    const out = await buildConversationContext(
      fakeDb([
        {
          sender_type: 'customer',
          content_type: 'audio',
          content_text: null,
          voice_transcript: 'Looking for 3BHK in Baner',
        },
        {
          sender_type: 'customer',
          content_type: 'audio',
          content_text: null,
          voice_transcript: null,
        },
        { sender_type: 'customer', content_text: '   ' },
        { sender_type: 'customer', content_text: null },
        { sender_type: 'customer', content_text: 'real' },
      ]),
      'conv-1'
    );
    expect(out).toEqual([
      { role: 'user', content: 'real' },
      { role: 'user', content: '[Voice note]: Looking for 3BHK in Baner' },
    ]);
  });

  it('includes templates, interactive messages, and media captions in context', async () => {
    const out = await buildConversationContext(
      fakeDb([
        {
          sender_type: 'customer',
          content_type: 'image',
          content_text: 'Floor plan reference',
        },
        {
          sender_type: 'bot',
          content_type: 'interactive',
          content_text: 'Pick a BHK configuration',
        },
        {
          sender_type: 'agent',
          content_type: 'template',
          content_text: 'Welcome to Skyline Heights!',
        },
      ]),
      'conv-1'
    );
    expect(out).toEqual([
      { role: 'assistant', content: '[Template]: Welcome to Skyline Heights!' },
      { role: 'assistant', content: '[Interactive]: Pick a BHK configuration' },
      { role: 'user', content: '[Image]: Floor plan reference' },
    ]);
  });
});
