import { NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { canEditSettings } from '@/lib/auth/roles';
import { extractTextFromPdf } from '@/lib/ai/pdf-extract';

const MAX_EXTRACT_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  let role;
  try {
    const ctx = await getCurrentAccount();
    role = ctx.role;
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!canEditSettings(role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json(
      { error: 'Expected multipart form data' },
      { status: 400 }
    );
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Missing file' }, { status: 400 });
  }

  if (file.size === 0) {
    return NextResponse.json({ error: 'File is empty' }, { status: 400 });
  }

  if (file.size > MAX_EXTRACT_BYTES) {
    return NextResponse.json(
      { error: 'File exceeds 10 MB limit' },
      { status: 413 }
    );
  }

  const fileName = file.name || 'document';
  const title = fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/[-_]/g, ' ')
    .trim();
  const isPdf =
    file.type === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const content = isPdf
      ? extractTextFromPdf(buffer)
      : buffer.toString('utf8').trim();

    if (!content || content.length < 10) {
      return NextResponse.json(
        {
          error: isPdf
            ? 'Could not extract readable text from this PDF (it may be scanned or image-only). Please paste the text content manually.'
            : 'File contains no readable text.',
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      title: title || fileName,
      content,
      char_count: content.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to extract document text',
      },
      { status: 422 }
    );
  }
}
