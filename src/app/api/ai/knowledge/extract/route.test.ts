import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const require = createRequire(import.meta.url);
const PDFDocument = require('pdfkit') as new (opts?: {
  compress?: boolean;
}) => {
  on(event: string, cb: (chunk: Buffer) => void): void;
  text(str: string): void;
  end(): void;
};

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: mocks.getCurrentAccount,
}));

function buildRealPdfBuffer(text: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ compress: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.text(text);
    doc.end();
  });
}

describe('POST /api/ai/knowledge/extract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentAccount.mockResolvedValue({
      userId: 'user-1',
      accountId: 'acc-1',
      role: 'admin',
    });
  });

  it('rejects agents and viewers with 403', async () => {
    mocks.getCurrentAccount.mockResolvedValueOnce({
      userId: 'user-2',
      accountId: 'acc-1',
      role: 'agent',
    });
    const form = new FormData();
    form.append('file', new File(['hello world test'], 'faq.txt'));
    const res = await POST(
      new Request('http://localhost/api/ai/knowledge/extract', {
        method: 'POST',
        body: form,
      })
    );
    expect(res.status).toBe(403);
  });

  it('extracts text from a real compressed PDF upload', async () => {
    const pdfBuf = await buildRealPdfBuffer(
      'Horizon Park Residences — 2BHK & 3BHK starting at Rs 95 Lakhs. Possession Dec 2027.'
    );
    const form = new FormData();
    form.append(
      'file',
      new File([new Uint8Array(pdfBuf)], 'horizon-park-brochure.pdf', {
        type: 'application/pdf',
      })
    );

    const res = await POST(
      new Request('http://localhost/api/ai/knowledge/extract', {
        method: 'POST',
        body: form,
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.title).toBe('horizon park brochure');
    expect(json.content).toContain('Horizon Park Residences');
    expect(json.content).toContain('Rs 95 Lakhs');
  });

  it('returns 422 when a PDF has no extractable text', async () => {
    const emptyPdfBuf = await buildRealPdfBuffer('');
    const form = new FormData();
    form.append(
      'file',
      new File([new Uint8Array(emptyPdfBuf)], 'scanned.pdf', {
        type: 'application/pdf',
      })
    );

    const res = await POST(
      new Request('http://localhost/api/ai/knowledge/extract', {
        method: 'POST',
        body: form,
      })
    );
    expect(res.status).toBe(422);
  });
});
