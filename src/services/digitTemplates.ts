import { BASE_ROIS } from '../data/rois';
import defaultDigitTemplatesJson from '../templates/digits.json';
import type {
  CalibrationSettings,
  DigitTemplateBank,
  RoiDef,
  RoiKey,
  UnitFormState,
  ViewportRect,
} from '../types/unit';
import { buildPreprocessedPatch, getAdjustedRoi } from './imagePrep';

export const TPL_STORAGE_KEY = 'fe_fortunes_weave_digit_templates_v1';

export const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/**
 * Bundled default digit templates (0-9) loaded from src/templates/digits.json.
 * Any user-extracted templates in localStorage are layered on top as overrides.
 */
export const DEFAULT_DIGIT_TEMPLATES: DigitTemplateBank = defaultDigitTemplatesJson;

export interface GlyphBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function loadCustomDigitOverrides(): DigitTemplateBank {
  try {
    const raw = localStorage.getItem(TPL_STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as DigitTemplateBank;
      if (saved && typeof saved === 'object') {
        const overrides: DigitTemplateBank = {};
        for (const digit of DIGITS) {
          if (saved[digit] && saved[digit] !== DEFAULT_DIGIT_TEMPLATES[digit]) {
            overrides[digit] = saved[digit];
          }
        }
        return overrides;
      }
    }
  } catch {
    // Ignore malformed localStorage value
  }
  return {};
}

export function saveCustomDigitOverrides(overrides: DigitTemplateBank): void {
  if (Object.keys(overrides).length === 0) {
    localStorage.removeItem(TPL_STORAGE_KEY);
    return;
  }
  localStorage.setItem(TPL_STORAGE_KEY, JSON.stringify(overrides));
}

export function getEffectiveDigitTemplates(overrides: DigitTemplateBank): DigitTemplateBank {
  return { ...DEFAULT_DIGIT_TEMPLATES, ...overrides };
}

export function countLoadedTemplates(templates: DigitTemplateBank): number {
  return DIGITS.filter((d) => Boolean(templates[d])).length;
}

/**
 * Segments a binarized patch canvas (black glyphs on white background)
 * into individual character bounding boxes via vertical projection.
 */
export function segmentGlyphsFromPatch(patchCanvas: HTMLCanvasElement): GlyphBox[] {
  const ctx = patchCanvas.getContext('2d');
  if (!ctx) return [];

  const { width: w, height: h } = patchCanvas;
  const data = ctx.getImageData(0, 0, w, h).data;

  const colInk = new Array<number>(w).fill(0);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      if (data[i] < 128) colInk[x]++;
    }
  }

  const boxes: GlyphBox[] = [];
  let inGlyph = false;
  let startX = 0;

  for (let x = 0; x < w; x++) {
    if (colInk[x] > 2 && !inGlyph) {
      inGlyph = true;
      startX = x;
    } else if (colInk[x] <= 2 && inGlyph) {
      inGlyph = false;
      if (x - startX >= 8) {
        // Ignore tiny dust specks
        let top = h;
        let bottom = 0;
        for (let gx = startX; gx < x; gx++) {
          for (let gy = 0; gy < h; gy++) {
            if (data[(gy * w + gx) * 4] < 128) {
              if (gy < top) top = gy;
              if (gy > bottom) bottom = gy;
            }
          }
        }
        if (bottom > top) {
          boxes.push({ x: startX, y: top, w: x - startX, h: bottom - top + 1 });
        }
      }
    }
  }

  // Handle a glyph touching the right edge of the patch
  if (inGlyph && w - startX >= 8) {
    let top = h;
    let bottom = 0;
    for (let gx = startX; gx < w; gx++) {
      for (let gy = 0; gy < h; gy++) {
        if (data[(gy * w + gx) * 4] < 128) {
          if (gy < top) top = gy;
          if (gy > bottom) bottom = gy;
        }
      }
    }
    if (bottom > top) {
      boxes.push({ x: startX, y: top, w: w - startX, h: bottom - top + 1 });
    }
  }

  return boxes;
}

export function glyphBoxToNormalizedVec(
  canvas: HTMLCanvasElement,
  box: GlyphBox,
  tw = 16,
  th = 24,
): { vec: Float32Array; dataUrl: string } {
  const tmp = document.createElement('canvas');
  tmp.width = tw;
  tmp.height = th;
  const tCtx = tmp.getContext('2d');
  const vec = new Float32Array(tw * th);
  if (!tCtx) return { vec, dataUrl: '' };

  tCtx.fillStyle = '#ffffff';
  tCtx.fillRect(0, 0, tw, th);
  tCtx.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, tw, th);

  const d = tCtx.getImageData(0, 0, tw, th).data;
  for (let i = 0; i < tw * th; i++) {
    vec[i] = d[i * 4] < 128 ? 1.0 : 0.0; // 1 = ink, 0 = background
  }

  return { vec, dataUrl: tmp.toDataURL('image/png') };
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA === 0 || normB === 0 ? 0 : dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function decodeTemplateVectors(
  templates: DigitTemplateBank,
): Promise<Record<string, Float32Array>> {
  const availableKeys = Object.keys(templates).filter((k) => Boolean(templates[k]));
  const tplVectors: Record<string, Float32Array> = {};

  await Promise.all(
    availableKeys.map(
      (k) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement('canvas');
            c.width = 16;
            c.height = 24;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, 16, 24);
              const d = ctx.getImageData(0, 0, 16, 24).data;
              const vec = new Float32Array(16 * 24);
              for (let i = 0; i < 16 * 24; i++) {
                vec[i] = d[i * 4] < 128 ? 1.0 : 0.0;
              }
              tplVectors[k] = vec;
            }
            resolve();
          };
          img.onerror = () => resolve();
          img.src = templates[k];
        }),
    ),
  );

  return tplVectors;
}

export async function matchNumberWithTemplates(
  patchCanvas: HTMLCanvasElement,
  templates: DigitTemplateBank,
  preDecodedVectors?: Record<string, Float32Array>,
): Promise<number | null> {
  const tplVectors = preDecodedVectors ?? (await decodeTemplateVectors(templates));
  if (Object.keys(tplVectors).length === 0) return null;

  const boxes = segmentGlyphsFromPatch(patchCanvas);
  if (boxes.length === 0) return null;

  let result = '';
  for (const box of boxes) {
    const { vec } = glyphBoxToNormalizedVec(patchCanvas, box);
    let bestDigit: string | null = null;
    let bestScore = -1;

    for (const [digit, tVec] of Object.entries(tplVectors)) {
      const score = cosineSimilarity(vec, tVec);
      if (score > bestScore) {
        bestScore = score;
        bestDigit = digit;
      }
    }

    // Require solid match; otherwise return null so Tesseract can handle it
    if (bestScore < 0.72 || bestDigit === null) return null;
    result += bestDigit;
  }

  return result ? parseInt(result, 10) : null;
}

export function autoExtractTemplatesFromImage(
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
  calibration: CalibrationSettings,
  form: UnitFormState,
  existingOverrides: DigitTemplateBank,
): { nextOverrides: DigitTemplateBank; capturedCount: number } {
  const nextOverrides: DigitTemplateBank = { ...existingOverrides };
  let capturedCount = 0;

  for (const [key, baseRoi] of Object.entries(BASE_ROIS) as [RoiKey, RoiDef][]) {
    if (baseRoi.kind !== 'num') continue;
    const valStr = String(form[key] || '').replace(/\D/g, '');
    if (!valStr) continue;

    const patch = buildPreprocessedPatch(
      sourceCanvas,
      getAdjustedRoi(baseRoi, viewport, calibration),
      calibration.threshold,
    );
    const boxes = segmentGlyphsFromPatch(patch);
    if (boxes.length !== valStr.length) continue; // Only learn from unambiguous clean segmentations

    for (let i = 0; i < valStr.length; i++) {
      const digit = valStr[i];
      if (!nextOverrides[digit]) {
        const { dataUrl } = glyphBoxToNormalizedVec(patch, boxes[i]);
        if (dataUrl) {
          nextOverrides[digit] = dataUrl;
          capturedCount++;
        }
      }
    }
  }

  return { nextOverrides, capturedCount };
}

export function downloadTemplatesJson(templates: DigitTemplateBank): void {
  const blob = new Blob([JSON.stringify(templates, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'digits.json';
  a.click();
  URL.revokeObjectURL(url);
}

export async function copyTemplatesJson(templates: DigitTemplateBank): Promise<boolean> {
  const jsonStr = JSON.stringify(templates, null, 2);

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(jsonStr);
      return true;
    } catch {
      // Fall back to execCommand below
    }
  }

  const ta = document.createElement('textarea');
  ta.value = jsonStr;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}
