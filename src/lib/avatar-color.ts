// Tailwind -600/-700 equivalents of the 8-hue palette so white initials meet
// >= 4.5:1 WCAG AA contrast across every avatar.
const AVATAR_COLORS = [
  '#DC2626',
  '#C2410C',
  '#A16207',
  '#15803D',
  '#0F766E',
  '#2563EB',
  '#7C3AED',
  '#BE185D',
];

export function avatarColorForName(name: string | null | undefined): string {
  if (!name) return '#4B5563'; // Gray-600 fallback (>= 4.5:1 with white text)
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function initialsForName(name: string | null | undefined): string {
  if (!name) return 'U';
  const parts = name.split(' ').filter(Boolean);
  if (parts.length === 0) return 'U';
  return parts
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}
