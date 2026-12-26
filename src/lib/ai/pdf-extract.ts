import zlib from 'node:zlib';

/**
 * Pure-Node PDF text extractor for Knowledge Base `.pdf` uploads.
 *
 * Why a pure-Node extractor instead of calling FileReader.readAsText() in the
 * browser or spawning an external binary:
 *   - Client-side readAsText() reads raw compressed binary streams (%PDF-1.x),
 *     indexing binary garbage into ai_knowledge_chunks.
 *   - Pure Node `zlib` inflation + content-stream parsing works identically on
 *     Linux VPS, Docker, and Vercel without native binaries (`poppler-utils`)
 *     or browser DOM polyfills (`DOMMatrix`, canvas).
 */

const PDF_MAGIC = '%PDF-';

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === 'n') out += '\n';
    else if (esc === 'r') out += '\r';
    else if (esc === 't') out += '\t';
    else if (esc === 'b') out += '\b';
    else if (esc === 'f') out += '\f';
    else if (esc === '(' || esc === ')' || esc === '\\') out += esc;
    else if (esc === '\r') {
      if (raw[i + 1] === '\n') i++;
    } else if (esc === '\n') {
      // Escaped newline in PDF string literal = line continuation
    } else if (esc >= '0' && esc <= '7') {
      let oct = esc;
      for (let k = 0; k < 2 && i + 1 < raw.length; k++) {
        const next = raw[i + 1];
        if (next >= '0' && next <= '7') {
          oct += next;
          i++;
        } else {
          break;
        }
      }
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += esc;
    }
  }
  return out;
}

function decodePdfHexString(
  hexRaw: string,
  cmap?: Map<string, string>
): string {
  const clean = hexRaw.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';

  // Try ToUnicode CMap lookup first if present (handles subsetted 2-byte / 1-byte CIDs)
  if (cmap && cmap.size > 0) {
    // Check 4-hex-digit (2-byte) codes, then 2-hex-digit (1-byte) codes
    if (clean.length % 4 === 0) {
      let mapped = '';
      let hits = 0;
      for (let i = 0; i < clean.length; i += 4) {
        const code = clean.slice(i, i + 4);
        const val = cmap.get(code);
        if (val !== undefined) {
          mapped += val;
          hits++;
        }
      }
      if (hits > 0 && hits * 4 >= clean.length / 2) {
        return mapped;
      }
    }
    if (clean.length % 2 === 0) {
      let mapped = '';
      let hits = 0;
      for (let i = 0; i < clean.length; i += 2) {
        const code = clean.slice(i, i + 2);
        const val = cmap.get(code);
        if (val !== undefined) {
          mapped += val;
          hits++;
        }
      }
      if (hits > 0 && hits * 2 >= clean.length / 2) {
        return mapped;
      }
    }
  }

  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = Buffer.from(padded, 'hex');
  // UTF-16BE BOM (FE FF)
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let text = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      text += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return text;
  }

  return bytes.toString('latin1');
}

function decodeHexToUnicode(hex: string): string {
  const padded = hex.length % 2 === 1 ? `0${hex}` : hex;
  const bytes = Buffer.from(padded, 'hex');
  if (bytes.length === 1) {
    return String.fromCharCode(bytes[0]);
  }
  let out = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
  }
  return out;
}

function parseToUnicodeCMap(streamText: string, cmap: Map<string, string>) {
  if (
    !streamText.includes('begincmap') &&
    !streamText.includes('beginbfchar')
  ) {
    return;
  }

  const bfcharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let match: RegExpExecArray | null;
  while ((match = bfcharRegex.exec(streamText)) !== null) {
    const pairRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let p: RegExpExecArray | null;
    while ((p = pairRegex.exec(match[1])) !== null) {
      cmap.set(p[1].toUpperCase(), decodeHexToUnicode(p[2]));
    }
  }

  const bfrangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((match = bfrangeRegex.exec(streamText)) !== null) {
    const lineRegex =
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]+)\])/g;
    let r: RegExpExecArray | null;
    while ((r = lineRegex.exec(match[1])) !== null) {
      const start = parseInt(r[1], 16);
      const end = parseInt(r[2], 16);
      const width = r[1].length;
      if (end < start || end - start > 512) continue;

      if (r[3]) {
        const destStart = parseInt(r[3], 16);
        for (let code = start; code <= end; code++) {
          const key = code.toString(16).toUpperCase().padStart(width, '0');
          const destHex = (destStart + (code - start))
            .toString(16)
            .toUpperCase()
            .padStart(r[3].length, '0');
          cmap.set(key, decodeHexToUnicode(destHex));
        }
      } else if (r[4]) {
        const items = [...r[4].matchAll(/<([0-9A-Fa-f]+)>/g)].map((m) => m[1]);
        for (let idx = 0; idx < items.length && start + idx <= end; idx++) {
          const key = (start + idx)
            .toString(16)
            .toUpperCase()
            .padStart(width, '0');
          cmap.set(key, decodeHexToUnicode(items[idx]));
        }
      }
    }
  }
}

function readBalancedLiteral(text: string, openIdx: number): [string, number] {
  let depth = 0;
  let i = openIdx;
  let content = '';
  for (; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') {
      content += ch;
      if (i + 1 < text.length) {
        i++;
        content += text[i];
      }
      continue;
    }
    if (ch === '(') {
      if (depth > 0) content += ch;
      depth++;
      continue;
    }
    if (ch === ')') {
      depth--;
      if (depth === 0) {
        return [decodePdfLiteralString(content), i + 1];
      }
      content += ch;
      continue;
    }
    content += ch;
  }
  return [decodePdfLiteralString(content), i];
}

function extractTextFromContentStream(
  streamText: string,
  cmap: Map<string, string>
): string[] {
  const chunks: string[] = [];
  const btEtRegex = /\bBT\b([\s\S]*?)\bET\b/g;
  let blockMatch: RegExpExecArray | null;

  while ((blockMatch = btEtRegex.exec(streamText)) !== null) {
    const block = blockMatch[1];
    let i = 0;
    let currentLine = '';
    const tokens: Array<{ type: 'str' | 'arr' | 'op'; val: string }> = [];

    while (i < block.length) {
      const ch = block[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (ch === '%') {
        while (i < block.length && block[i] !== '\n' && block[i] !== '\r') i++;
        continue;
      }
      if (ch === '(') {
        const [str, nextIdx] = readBalancedLiteral(block, i);
        tokens.push({ type: 'str', val: str });
        i = nextIdx;
        continue;
      }
      if (ch === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1);
        if (end !== -1) {
          tokens.push({
            type: 'str',
            val: decodePdfHexString(block.slice(i + 1, end), cmap),
          });
          i = end + 1;
          continue;
        }
      }
      if (ch === '[') {
        let j = i + 1;
        let arrText = '';
        while (j < block.length && block[j] !== ']') {
          if (block[j] === '(') {
            const [s, nextIdx] = readBalancedLiteral(block, j);
            arrText += s;
            j = nextIdx;
          } else if (block[j] === '<' && block[j + 1] !== '<') {
            const end = block.indexOf('>', j + 1);
            if (end !== -1) {
              arrText += decodePdfHexString(block.slice(j + 1, end), cmap);
              j = end + 1;
            } else {
              j++;
            }
          } else if (block[j] === '-' || /[0-9]/.test(block[j])) {
            const numMatch = /^-?[0-9]+(?:\.[0-9]+)?/.exec(block.slice(j));
            if (numMatch) {
              const kerning = parseFloat(numMatch[0]);
              // Large negative kerning in PDF TJ arrays represents a word space
              if (kerning <= -150 && arrText && !arrText.endsWith(' ')) {
                arrText += ' ';
              }
              j += numMatch[0].length;
            } else {
              j++;
            }
          } else {
            j++;
          }
        }
        tokens.push({ type: 'arr', val: arrText });
        i = j < block.length ? j + 1 : j;
        continue;
      }

      // Read word / operator / number
      const wordMatch = /^[^\s()<>[\]/%]+/.exec(block.slice(i));
      if (wordMatch) {
        tokens.push({ type: 'op', val: wordMatch[0] });
        i += wordMatch[0].length;
      } else {
        i++;
      }
    }

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (tok.type !== 'op') continue;

      if (tok.val === 'Tj' || tok.val === "'" || tok.val === '"') {
        const prev = tokens[t - 1];
        if (prev && prev.type === 'str') {
          if (tok.val === "'" || tok.val === '"') {
            if (currentLine.trim()) chunks.push(currentLine.trim());
            currentLine = prev.val;
          } else {
            currentLine += prev.val;
          }
        }
      } else if (tok.val === 'TJ') {
        const prev = tokens[t - 1];
        if (prev && prev.type === 'arr') {
          currentLine += prev.val;
        }
      } else if (tok.val === 'Td' || tok.val === 'TD' || tok.val === 'T*') {
        if (currentLine.trim()) {
          chunks.push(currentLine.trim());
          currentLine = '';
        }
      } else if (tok.val === 'Tm') {
        if (currentLine.trim()) {
          chunks.push(currentLine.trim());
          currentLine = '';
        }
      }
    }
    if (currentLine.trim()) {
      chunks.push(currentLine.trim());
    }
  }

  return chunks;
}

function tryInflate(buf: Buffer): Buffer | null {
  try {
    return zlib.inflateSync(buf);
  } catch {
    try {
      return zlib.inflateRawSync(buf);
    } catch {
      return null;
    }
  }
}

export function extractTextFromPdf(input: Buffer | Uint8Array): string {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const header = buffer.subarray(0, 1024).toString('latin1');
  if (!header.includes(PDF_MAGIC)) {
    throw new Error('Invalid PDF file');
  }

  const rawLatin1 = buffer.toString('latin1');
  if (/\/Encrypt\b/.test(rawLatin1)) {
    throw new Error('Encrypted PDFs are not supported');
  }

  const decodedStreams: string[] = [];
  const streamRegex = /(<<[\s\S]*?>>)\s*stream\r?\n/g;
  let m: RegExpExecArray | null;

  while ((m = streamRegex.exec(rawLatin1)) !== null) {
    const dict = m[1];
    const startIdx = m.index + m[0].length;
    const endIdx = rawLatin1.indexOf('endstream', startIdx);
    if (endIdx === -1) break;

    let streamEnd = endIdx;
    while (
      streamEnd > startIdx &&
      (rawLatin1[streamEnd - 1] === '\n' || rawLatin1[streamEnd - 1] === '\r')
    ) {
      streamEnd--;
    }

    const slice = buffer.subarray(startIdx, streamEnd);
    const isFlate = /\/FlateDecode\b/.test(dict);
    const rawContent = isFlate ? tryInflate(slice) : slice;
    if (rawContent) {
      decodedStreams.push(rawContent.toString('latin1'));
    }
  }

  // Pass 1: collect all ToUnicode CMaps across streams
  const cmap = new Map<string, string>();
  for (const stream of decodedStreams) {
    parseToUnicodeCMap(stream, cmap);
  }

  // Pass 2: extract text from BT..ET content streams
  const allLines: string[] = [];
  for (const stream of decodedStreams) {
    if (/\bBT\b/.test(stream) && /\bET\b/.test(stream)) {
      allLines.push(...extractTextFromContentStream(stream, cmap));
    }
  }

  // Fallback for uncompressed content directly in PDF body outside stream markers
  if (allLines.length === 0 && /\bBT\b/.test(rawLatin1)) {
    allLines.push(...extractTextFromContentStream(rawLatin1, cmap));
  }

  return allLines
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}
