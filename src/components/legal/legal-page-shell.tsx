import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { DEFAULT_BRAND_CONFIG, type BrandConfig } from '@/lib/brand';

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern =
    /(\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|_([^_]+)_)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    if (match[2] && match[3]) {
      const label = match[2];
      const href = match[3];
      const isExternal = href.startsWith('http');
      parts.push(
        isExternal ? (
          <a
            key={idx++}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-4 hover:opacity-80"
          >
            {label}
          </a>
        ) : (
          <Link
            key={idx++}
            href={href}
            className="text-primary underline underline-offset-4 hover:opacity-80"
          >
            {label}
          </Link>
        )
      );
    } else if (match[4]) {
      parts.push(
        <code
          key={idx++}
          className="bg-muted text-foreground rounded px-1.5 py-0.5 font-mono text-[0.85em]"
        >
          {match[4]}
        </code>
      );
    } else if (match[5]) {
      parts.push(
        <strong key={idx++} className="text-foreground font-semibold">
          {match[5]}
        </strong>
      );
    } else if (match[6]) {
      parts.push(<em key={idx++}>{match[6]}</em>);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(trimmed);
}

/**
 * Lightweight deterministic Markdown renderer tailored to
 * `docs/meta-compliance/*.md` without adding extra runtime packages.
 */
export function MarkdownDocument({ markdown }: { markdown: string }) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed === '---' || trimmed === '***') {
      blocks.push(<hr key={key++} className="border-border my-6" />);
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={key++}
          className="border-border bg-muted text-foreground my-4 overflow-x-auto rounded-lg border p-4 font-mono text-xs leading-relaxed"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2]);
      if (level === 1) {
        blocks.push(
          <h1
            key={key++}
            className="text-foreground mb-4 text-3xl font-bold tracking-tight"
          >
            {content}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={key++}
            className="text-foreground mt-8 mb-3 text-xl font-semibold tracking-tight"
          >
            {content}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3
            key={key++}
            className="text-foreground mt-6 mb-2 text-base font-semibold"
          >
            {content}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={key++}
            className="text-foreground mt-4 mb-1.5 text-sm font-semibold"
          >
            {content}
          </h4>
        );
      }
      i++;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="border-primary/40 bg-primary/5 text-muted-foreground my-4 rounded-r-lg border-l-4 px-4 py-3 text-sm leading-relaxed"
        >
          {renderInline(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = parseTableRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={key++}
          className="border-border my-4 overflow-x-auto rounded-lg border"
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-muted/70 text-foreground">
              <tr>
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="border-border border-b px-3 py-2.5 font-semibold"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-border border-b last:border-0">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="text-muted-foreground px-3 py-2.5 align-top"
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const isOrdered = /^\d+\.\s+/.test(trimmed);
      const items: { text: string; sub: string[] }[] = [];

      while (i < lines.length) {
        const cur = lines[i];
        const curTrim = cur.trim();
        if (!curTrim) break;

        if (
          !cur.startsWith('  ') &&
          ((isOrdered && /^\d+\.\s+/.test(curTrim)) ||
            (!isOrdered && /^[-*]\s+/.test(curTrim)))
        ) {
          items.push({
            text: curTrim.replace(isOrdered ? /^\d+\.\s+/ : /^[-*]\s+/, ''),
            sub: [],
          });
          i++;
          continue;
        }

        if (
          cur.startsWith('  ') &&
          items.length > 0 &&
          (/^[-*]\s+/.test(curTrim) || /^\d+\.\s+/.test(curTrim))
        ) {
          items[items.length - 1].sub.push(
            curTrim.replace(/^([-*]|\d+\.)\s+/, '')
          );
          i++;
          continue;
        }

        if (cur.startsWith('  ') && items.length > 0) {
          items[items.length - 1].text += ` ${curTrim}`;
          i++;
          continue;
        }

        break;
      }

      const ListTag = isOrdered ? 'ol' : 'ul';
      blocks.push(
        <ListTag
          key={key++}
          className={
            isOrdered
              ? 'text-muted-foreground my-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed'
              : 'text-muted-foreground my-3 list-disc space-y-2 pl-5 text-sm leading-relaxed'
          }
        >
          {items.map((item, idx) => (
            <li key={idx}>
              <span>{renderInline(item.text)}</span>
              {item.sub.length > 0 && (
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  {item.sub.map((sub, sIdx) => (
                    <li key={sIdx}>{renderInline(sub)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ListTag>
      );
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const curTrim = lines[i].trim();
      if (
        !curTrim ||
        curTrim === '---' ||
        curTrim.startsWith('#') ||
        curTrim.startsWith('>') ||
        curTrim.startsWith('```') ||
        curTrim.startsWith('|') ||
        /^[-*]\s+/.test(curTrim) ||
        /^\d+\.\s+/.test(curTrim)
      ) {
        break;
      }
      paraLines.push(curTrim);
      i++;
    }

    blocks.push(
      <p
        key={key++}
        className="text-muted-foreground my-3 text-sm leading-relaxed"
      >
        {renderInline(paraLines.join(' '))}
      </p>
    );
  }

  return <div>{blocks}</div>;
}

export function LegalPageShell({
  active,
  banner,
  brand = DEFAULT_BRAND_CONFIG,
  children,
}: {
  active: 'privacy' | 'terms' | 'data-deletion';
  banner?: ReactNode;
  brand?: BrandConfig;
  children: ReactNode;
}) {
  return (
    <div className="bg-background text-foreground min-h-screen">
      <header className="border-border bg-card/80 sticky top-0 z-30 border-b backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <a
            href={brand.parentSiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5"
          >
            <div className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg text-sm font-bold">
              {brand.appMonogram}
            </div>
            <span className="text-foreground text-base font-semibold">
              {brand.appName}
            </span>
          </a>

          <nav className="flex items-center gap-4 text-xs font-medium sm:text-sm">
            <a
              href={brand.privacyPolicyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={
                active === 'privacy'
                  ? 'text-primary font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }
            >
              Privacy
            </a>
            <a
              href={brand.termsOfServiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={
                active === 'terms'
                  ? 'text-primary font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }
            >
              Terms
            </a>
            <Link
              href="/data-deletion"
              className={
                active === 'data-deletion'
                  ? 'text-primary font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }
            >
              Data Deletion
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 flex items-center justify-between gap-4">
          <a
            href={brand.parentSiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium"
          >
            <ArrowLeft className="size-3.5" />
            Back to {brand.parentBrandName}
          </a>
          <span className="border-border bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs">
            <ShieldCheck className="text-primary size-3.5" />
            Meta Platform Compliant
          </span>
        </div>

        {banner ? <div className="mb-6">{banner}</div> : null}

        <article className="border-border bg-card rounded-2xl border p-6 shadow-sm sm:p-10">
          {children}
        </article>
      </main>

      <footer className="border-border text-muted-foreground border-t py-6 text-center text-xs">
        <p>
          {brand.appName} · Questions? Contact{' '}
          <a
            href={`mailto:${brand.supportEmail}`}
            className="text-foreground underline underline-offset-4"
          >
            {brand.supportEmail}
          </a>
        </p>
      </footer>
    </div>
  );
}
