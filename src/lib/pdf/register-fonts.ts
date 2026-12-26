import { Font } from '@react-pdf/renderer';
import path from 'node:path';

let fontsRegistered = false;

/**
 * Registers the bundled NotoSans font family (Regular + Bold) with
 * @react-pdf/renderer so Unicode currency symbols such as ₹ (U+20B9)
 * render cleanly instead of falling back to Helvetica's WinAnsi
 * encoding (where ₹ corrupts into broken glyphs next to 1Cr / 2Cr).
 *
 * Also disables mid-word hyphenation so formatted currency figures and
 * RERA identifiers never split awkwardly across lines.
 */
export function registerPdfFonts(): void {
  if (fontsRegistered) return;

  const isBrowser = typeof window !== 'undefined';
  const regularSrc = isBrowser
    ? '/fonts/NotoSans-Regular.ttf'
    : path.join(process.cwd(), 'public', 'fonts', 'NotoSans-Regular.ttf');
  const boldSrc = isBrowser
    ? '/fonts/NotoSans-Bold.ttf'
    : path.join(process.cwd(), 'public', 'fonts', 'NotoSans-Bold.ttf');

  Font.register({
    family: 'NotoSans',
    fonts: [
      { src: regularSrc, fontWeight: 'normal' },
      { src: boldSrc, fontWeight: 'bold' },
    ],
  });

  Font.registerHyphenationCallback((word) => [word]);
  fontsRegistered = true;
}
