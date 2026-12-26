import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeSocialCropPlan,
  INSTAGRAM_MAX_RATIO,
  INSTAGRAM_MIN_RATIO,
  isValidAspectRatioPreset,
  readDefaultAspectRatio,
  saveDefaultAspectRatio,
  SOCIAL_ASPECT_RATIO_STORAGE_KEY,
} from './image-crop';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('social image auto-crop helpers', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createMemoryStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps valid feed aspect ratios untouched under auto preset', () => {
    const plan = computeSocialCropPlan(1600, 1200, 'auto'); // 4:3 (1.333)
    expect(plan.wasCropped).toBe(false);
    expect(plan.sx).toBe(0);
    expect(plan.sy).toBe(0);
    expect(plan.outWidth).toBe(1080);
    expect(plan.outHeight).toBe(810);
    expect(plan.aspectRatio).toBeCloseTo(4 / 3, 2);
  });

  it('auto-crops tall 9:16 images to 4:5 (0.8) under auto preset', () => {
    const plan = computeSocialCropPlan(1080, 1920, 'auto');
    expect(plan.wasCropped).toBe(true);
    expect(plan.sWidth).toBe(1080);
    expect(plan.sHeight).toBe(1350);
    expect(plan.sy).toBe(285);
    expect(plan.outWidth).toBe(1080);
    expect(plan.outHeight).toBe(1350);
    expect(plan.aspectRatio).toBeGreaterThanOrEqual(INSTAGRAM_MIN_RATIO);
  });

  it('auto-crops ultra-wide 21:9 images to <= 1.91:1 under auto preset', () => {
    const plan = computeSocialCropPlan(2560, 1080, 'auto');
    expect(plan.wasCropped).toBe(true);
    expect(plan.outWidth).toBe(1080);
    expect(plan.outWidth / plan.outHeight).toBeLessThanOrEqual(
      INSTAGRAM_MAX_RATIO
    );
  });

  it('center-crops landscape image to exact 1:1 square', () => {
    const plan = computeSocialCropPlan(1920, 1080, '1:1');
    expect(plan.wasCropped).toBe(true);
    expect(plan.sWidth).toBe(1080);
    expect(plan.sHeight).toBe(1080);
    expect(plan.sx).toBe(420);
    expect(plan.sy).toBe(0);
    expect(plan.outWidth).toBe(1080);
    expect(plan.outHeight).toBe(1080);
  });

  it('guarantees Instagram-safe aspect ratio bounds even on odd-pixel widths for 4:5 and 1.91:1', () => {
    const portrait = computeSocialCropPlan(499, 900, '4:5');
    expect(portrait.outWidth / portrait.outHeight).toBeGreaterThanOrEqual(
      INSTAGRAM_MIN_RATIO
    );

    const landscape = computeSocialCropPlan(499, 200, '1.91:1');
    expect(landscape.outWidth / landscape.outHeight).toBeLessThanOrEqual(
      INSTAGRAM_MAX_RATIO
    );
  });

  it('upscales tiny images to Meta minimum width of 320px', () => {
    const plan = computeSocialCropPlan(200, 200, '1:1');
    expect(plan.outWidth).toBe(320);
    expect(plan.outHeight).toBe(320);
  });

  it('persists and restores the most recently used default aspect ratio', () => {
    expect(readDefaultAspectRatio()).toBe('auto');

    saveDefaultAspectRatio('4:5');
    expect(window.localStorage.getItem(SOCIAL_ASPECT_RATIO_STORAGE_KEY)).toBe(
      '4:5'
    );
    expect(readDefaultAspectRatio()).toBe('4:5');

    window.localStorage.setItem(SOCIAL_ASPECT_RATIO_STORAGE_KEY, 'invalid');
    expect(readDefaultAspectRatio()).toBe('auto');
    expect(isValidAspectRatioPreset('1.91:1')).toBe(true);
    expect(isValidAspectRatioPreset('16:9')).toBe(false);
  });
});
