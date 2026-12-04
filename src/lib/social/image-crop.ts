/**
 * Lightweight client-side auto-crop and aspect-ratio preference helpers
 * for Social Media publishing (Instagram Business + Facebook Pages).
 *
 * Meta's Instagram Graph API rejects WebP uploads, images wider than
 * 1.91:1 or taller than 4:5 (0.8), widths under 320px, and files over
 * 8 MB. Normalizing uploads to JPEG at a supported feed aspect ratio
 * eliminates error 36000 / 36003 failures before hitting storage or Meta.
 */

export type SocialAspectRatioPreset = 'auto' | '1:1' | '4:5' | '1.91:1';

export const SOCIAL_ASPECT_RATIO_PRESETS: ReadonlyArray<{
  value: SocialAspectRatioPreset;
  ratioLabel: string;
}> = [
  { value: 'auto', ratioLabel: 'Auto' },
  { value: '1:1', ratioLabel: '1:1' },
  { value: '4:5', ratioLabel: '4:5' },
  { value: '1.91:1', ratioLabel: '1.91:1' },
];

export const SOCIAL_ASPECT_RATIO_STORAGE_KEY =
  'wacrm:social:default-aspect-ratio';

export const INSTAGRAM_MIN_RATIO = 0.8; // 4:5
export const INSTAGRAM_MAX_RATIO = 1.91; // 1.91:1
const SAFE_MAX_RATIO = 1080 / 566; // ~1.9081, avoids rounding past 1.91
const MIN_OUTPUT_WIDTH = 320;
const MAX_OUTPUT_WIDTH = 1080;

export interface SocialCropPlan {
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
  outWidth: number;
  outHeight: number;
  aspectRatio: number;
  wasCropped: boolean;
}

export function isValidAspectRatioPreset(
  value: unknown
): value is SocialAspectRatioPreset {
  return (
    value === 'auto' || value === '1:1' || value === '4:5' || value === '1.91:1'
  );
}

/**
 * Read the user's most recently selected aspect-ratio preset from
 * localStorage. Falls back to `'auto'` on SSR or missing/invalid storage.
 */
export function readDefaultAspectRatio(): SocialAspectRatioPreset {
  if (typeof window === 'undefined') return 'auto';
  try {
    const saved = window.localStorage.getItem(SOCIAL_ASPECT_RATIO_STORAGE_KEY);
    return isValidAspectRatioPreset(saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

/**
 * Persist the selected aspect-ratio preset so future posts auto-select
 * the most recently used ratio.
 */
export function saveDefaultAspectRatio(preset: SocialAspectRatioPreset): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOCIAL_ASPECT_RATIO_STORAGE_KEY, preset);
  } catch {
    // Ignore storage quota or private-browsing failures
  }
}

/**
 * Compute a centered source crop rectangle and Meta-safe JPEG output
 * dimensions for `srcWidth × srcHeight` under the given preset.
 *
 * Guarantees output dimensions satisfy:
 *   - 320px <= outWidth <= 1080px
 *   - 0.8 <= outWidth / outHeight <= 1.91 (even after integer rounding)
 */
export function computeSocialCropPlan(
  srcWidth: number,
  srcHeight: number,
  preset: SocialAspectRatioPreset
): SocialCropPlan {
  if (
    !Number.isFinite(srcWidth) ||
    !Number.isFinite(srcHeight) ||
    srcWidth <= 0 ||
    srcHeight <= 0
  ) {
    throw new Error('Invalid image dimensions');
  }

  const srcRatio = srcWidth / srcHeight;
  let targetRatio: number;
  let forceCrop = true;

  if (preset === '1:1') {
    targetRatio = 1;
  } else if (preset === '4:5') {
    targetRatio = INSTAGRAM_MIN_RATIO;
  } else if (preset === '1.91:1') {
    targetRatio = SAFE_MAX_RATIO;
  } else {
    // 'auto': keep valid feed ratios as-is, center-crop outliers into [0.8, 1.91]
    if (srcRatio < INSTAGRAM_MIN_RATIO) {
      targetRatio = INSTAGRAM_MIN_RATIO;
    } else if (srcRatio > INSTAGRAM_MAX_RATIO) {
      targetRatio = SAFE_MAX_RATIO;
    } else {
      targetRatio = srcRatio;
      forceCrop = false;
    }
  }

  let sx = 0;
  let sy = 0;
  let sWidth = srcWidth;
  let sHeight = srcHeight;

  if (forceCrop && Math.abs(srcRatio - targetRatio) > 0.002) {
    if (srcRatio > targetRatio) {
      sHeight = srcHeight;
      sWidth = Math.max(1, Math.round(srcHeight * targetRatio));
      sx = Math.max(0, Math.floor((srcWidth - sWidth) / 2));
    } else {
      sWidth = srcWidth;
      sHeight = Math.max(1, Math.round(srcWidth / targetRatio));
      sy = Math.max(0, Math.floor((srcHeight - sHeight) / 2));
    }
  }

  const wasCropped =
    sx > 0 || sy > 0 || sWidth < srcWidth || sHeight < srcHeight;

  const outWidth = Math.min(
    MAX_OUTPUT_WIDTH,
    Math.max(MIN_OUTPUT_WIDTH, sWidth)
  );

  let outHeight: number;
  if (targetRatio === INSTAGRAM_MIN_RATIO) {
    // Floor height so outWidth / outHeight >= 0.8 even after integer rounding
    outHeight = Math.max(1, Math.floor(outWidth / INSTAGRAM_MIN_RATIO));
  } else if (targetRatio === SAFE_MAX_RATIO) {
    // Ceil height so outWidth / outHeight <= 1.91 even after integer rounding
    outHeight = Math.max(1, Math.ceil(outWidth / SAFE_MAX_RATIO));
  } else if (targetRatio === 1) {
    outHeight = outWidth;
  } else {
    outHeight = Math.max(1, Math.round(outWidth / targetRatio));
    if (outWidth / outHeight < INSTAGRAM_MIN_RATIO) {
      outHeight = Math.floor(outWidth / INSTAGRAM_MIN_RATIO);
    } else if (outWidth / outHeight > INSTAGRAM_MAX_RATIO) {
      outHeight = Math.ceil(outWidth / SAFE_MAX_RATIO);
    }
  }

  return {
    sx,
    sy,
    sWidth,
    sHeight,
    outWidth,
    outHeight,
    aspectRatio: outWidth / outHeight,
    wasCropped,
  };
}

function loadImageElement(file: File): Promise<{
  width: number;
  height: number;
  source: CanvasImageSource;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        source: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file'));
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode cropped JPEG'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Center-crop and encode an uploaded image as a Meta-compatible JPEG
 * matching the selected aspect ratio and supported feed dimensions.
 */
export async function autoCropSocialImage(
  file: File,
  preset: SocialAspectRatioPreset
): Promise<{
  file: File;
  width: number;
  height: number;
  aspectRatio: number;
  wasCropped: boolean;
}> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return {
      file,
      width: 0,
      height: 0,
      aspectRatio: 1,
      wasCropped: false,
    };
  }

  const loaded = await loadImageElement(file);
  try {
    const plan = computeSocialCropPlan(loaded.width, loaded.height, preset);
    const canvas = document.createElement('canvas');
    canvas.width = plan.outWidth;
    canvas.height = plan.outHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    // Fill with white so transparent PNGs encode cleanly as JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, plan.outWidth, plan.outHeight);
    ctx.drawImage(
      loaded.source,
      plan.sx,
      plan.sy,
      plan.sWidth,
      plan.sHeight,
      0,
      0,
      plan.outWidth,
      plan.outHeight
    );

    let blob = await canvasToJpegBlob(canvas, 0.9);
    if (blob.size > 5 * 1024 * 1024) {
      blob = await canvasToJpegBlob(canvas, 0.78);
    }
    if (blob.size > 7.5 * 1024 * 1024) {
      blob = await canvasToJpegBlob(canvas, 0.65);
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'post-image';
    const croppedFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
    });

    return {
      file: croppedFile,
      width: plan.outWidth,
      height: plan.outHeight,
      aspectRatio: plan.aspectRatio,
      wasCropped: plan.wasCropped,
    };
  } finally {
    loaded.cleanup();
  }
}
