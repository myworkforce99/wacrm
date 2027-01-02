import { describe, expect, it } from 'vitest';
import { avatarColorForName, initialsForName } from './avatar-color';

function relativeLuminance(hex: string): number {
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255)
    .map((c) =>
      c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastWithWhite(hex: string): number {
  return 1.05 / (relativeLuminance(hex) + 0.05);
}

describe('avatarColorForName', () => {
  it('returns >= 4.5:1 contrast with white text for all sampled names and fallback', () => {
    const samples = [
      null,
      undefined,
      '',
      'A',
      'Ankit Mehta',
      'Sneha Patel',
      'Priya Singh',
      'Rahul Desai',
      'Rohan Nair',
      'Kavita Sharma',
      'Vikramaditya Singhania',
      'Test Lead 99acres',
      'Bandra West Buyer',
      'Zoya Khan',
    ];
    for (const sample of samples) {
      const hex = avatarColorForName(sample);
      expect(
        contrastWithWhite(hex),
        `${sample} -> ${hex}`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('initialsForName', () => {
  it('extracts up to two uppercase initials', () => {
    expect(initialsForName('Sneha Patel')).toBe('SP');
    expect(initialsForName('Vikramaditya')).toBe('V');
    expect(initialsForName(null)).toBe('U');
  });
});
