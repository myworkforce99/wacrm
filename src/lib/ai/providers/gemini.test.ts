import { describe, it, expect, vi, afterEach } from 'vitest';
import { generateGemini } from './gemini';

describe('generateGemini', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });
  it('translates messages to Gemini format and parses successful response', async () => {
    let capturedBody!: {
      contents: { role: string; parts: { text: string }[] }[];
      systemInstruction: { parts: { text: string }[] };
    };
    global.fetch = vi
      .fn()
      .mockImplementation(async (_url: string, init?: RequestInit) => {
        capturedBody = JSON.parse(init?.body as string);
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: 'Here is your recommendation.' }],
                },
              },
            ],
            usageMetadata: {
              promptTokenCount: 15,
              candidatesTokenCount: 10,
              totalTokenCount: 25,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

    const res = await generateGemini({
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
      systemPrompt: 'Be a helpful real estate agent',
      messages: [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi' },
        { role: 'user', content: 'Looking for 3BHK' },
      ],
      timeoutMs: 5000,
    });

    expect(res.text).toBe('Here is your recommendation.');
    expect(res.usage).toEqual({
      promptTokens: 15,
      completionTokens: 10,
      totalTokens: 25,
    });
    expect(capturedBody.contents).toHaveLength(3);
    expect(capturedBody.contents[0].role).toBe('user');
    expect(capturedBody.contents[1].role).toBe('model');
    expect(capturedBody.systemInstruction.parts[0].text).toBe(
      'Be a helpful real estate agent'
    );
  });

  it('throws AiError on 402 prepayment credits depleted instead of returning demo copy', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 402,
            message: 'Your prepayment credits are depleted.',
            status: 'RESOURCE_EXHAUSTED',
          },
        }),
        { status: 402, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(
      generateGemini({
        apiKey: 'test-key',
        model: 'gemini-2.5-flash',
        systemPrompt: 'You are a real estate assistant.',
        messages: [
          {
            role: 'user',
            content:
              'Can you recommend a 3BHK flat in Powai with possession in 2026 under ₹2 Cr?',
          },
        ],
        timeoutMs: 5000,
      })
    ).rejects.toMatchObject({
      name: 'AiError',
      code: 'provider_error',
      status: 502,
      message:
        'Google Gemini API error (402): Your prepayment credits are depleted.',
    });
  });

  it('throws invalid_key AiError on 401 and rate_limited AiError on 429', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: 'API key not valid.' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(
      generateGemini({
        apiKey: 'bad-key',
        model: 'gemini-2.5-flash',
        systemPrompt: 'Connectivity check',
        messages: [{ role: 'user', content: 'ping' }],
        timeoutMs: 5000,
      })
    ).rejects.toMatchObject({
      name: 'AiError',
      code: 'invalid_key',
      status: 401,
    });

    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: 'Quota exceeded.' },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(
      generateGemini({
        apiKey: 'test-key',
        model: 'gemini-2.5-flash',
        systemPrompt: 'Assistant',
        messages: [{ role: 'user', content: 'hi' }],
        timeoutMs: 5000,
      })
    ).rejects.toMatchObject({
      name: 'AiError',
      code: 'rate_limited',
      status: 502,
    });
  });

  it('appends a user turn when conversation history ends on a model turn', async () => {
    let capturedBody!: {
      contents: { role: string; parts: { text: string }[] }[];
    };
    global.fetch = vi
      .fn()
      .mockImplementation(async (_url: string, init?: RequestInit) => {
        capturedBody = JSON.parse(init?.body as string);
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Follow-up' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

    const res = await generateGemini({
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
      systemPrompt: 'Helpful advisor',
      messages: [
        { role: 'user', content: 'Share 3BHK details' },
        { role: 'assistant', content: 'Sent brochure for Skyline Heights' },
      ],
      timeoutMs: 5000,
    });

    expect(res.text).toBe('Follow-up');
    expect(capturedBody.contents.at(-1)?.role).toBe('user');
  });
});
