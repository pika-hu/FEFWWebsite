import { getSingleUnitRois } from '../data/rois';
import defaultDigitTemplatesJson from '../templates/digits.json';
import type {
  CalibrationSettings,
  DigitTemplateBank,
  RoiDef,
  RoiKey,
  SingleUnitLayout,
  UnitFormState,
  ViewportRect,
} from '../types/unit';
import { buildSingleUnitPatch, getAdjustedRoi } from './imagePrep';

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

function buildTightBox(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  xStart: number,
  xEnd: number,
): GlyphBox | null {
  let left = xEnd;
  let right = xStart;
  let top = h;
  let bottom = -1;

  for (let gx = xStart; gx < xEnd; gx++) {
    for (let gy = 0; gy < h; gy++) {
      if (data[(gy * w + gx) * 4] < 128) {
        if (gx < left) left = gx;
        if (gx > right) right = gx;
        if (gy < top) top = gy;
        if (gy > bottom) bottom = gy;
      }
    }
  }

  if (bottom < top || right < left) return null;
  const bw = right - left + 1;
  const bh = bottom - top + 1;
  if (bw < 8) return null;
  return { x: left, y: top, w: bw, h: bh };
}

/**
 * Splits overly wide merged boxes (e.g. "50" where '5' and '0' touch by 1-2px on a scaled
 * OBS stream) along the minimum-ink vertical valley in the middle of the box.
 * Single serif digits have w/h <= 0.85; two touching digits have w/h >= 1.15.
 */
function splitTouchingGlyphBox(
  box: GlyphBox,
  colInk: readonly number[],
  data: Uint8ClampedArray,
  w: number,
  h: number,
  depth = 0,
): GlyphBox[] {
  if (depth >= 3 || box.w / box.h <= 1.05) {
    return [box];
  }

  const searchStart = box.x + Math.max(8, Math.floor(box.w * 0.25));
  const searchEnd = box.x + Math.min(box.w - 8, Math.ceil(box.w * 0.75));
  if (searchEnd <= searchStart) return [box];

  let bestX = -1;
  let minInk = Infinity;
  const midX = box.x + box.w / 2;

  for (let x = searchStart; x <= searchEnd; x++) {
    const ink = colInk[x];
    // Prefer lower ink; break ties closer to the horizontal center of the box
    if (
      ink < minInk ||
      (ink === minInk && Math.abs(x - midX) < Math.abs(bestX - midX))
    ) {
      minInk = ink;
      bestX = x;
    }
  }

  if (bestX < 0) return [box];

  const leftBox = buildTightBox(data, w, h, box.x, bestX);
  const rightBox = buildTightBox(data, w, h, bestX + 1, box.x + box.w);
  if (!leftBox || !rightBox) return [box];

  return [
    ...splitTouchingGlyphBox(leftBox, colInk, data, w, h, depth + 1),
    ...splitTouchingGlyphBox(rightBox, colInk, data, w, h, depth + 1),
  ];
}

/**
 * Segments a binarized patch canvas (black glyphs on white background)
 * into individual character bounding boxes via vertical projection, with
 * automatic valley-splitting for touching digits on scaled/compressed streams.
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

  const rawBoxes: GlyphBox[] = [];
  let inGlyph = false;
  let startX = 0;

  for (let x = 0; x < w; x++) {
    if (colInk[x] > 2 && !inGlyph) {
      inGlyph = true;
      startX = x;
    } else if (colInk[x] <= 2 && inGlyph) {
      inGlyph = false;
      const box = buildTightBox(data, w, h, startX, x);
      if (box) rawBoxes.push(box);
    }
  }

  // Handle a glyph touching the right edge of the patch
  if (inGlyph) {
    const box = buildTightBox(data, w, h, startX, w);
    if (box) rawBoxes.push(box);
  }

  const finalBoxes: GlyphBox[] = [];
  for (const box of rawBoxes) {
    finalBoxes.push(...splitTouchingGlyphBox(box, colInk, data, w, h));
  }

  return finalBoxes;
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
  layout: SingleUnitLayout = 'view-status',
): { nextOverrides: DigitTemplateBank; capturedCount: number } {
  const nextOverrides: DigitTemplateBank = { ...existingOverrides };
  let capturedCount = 0;
  const rois = getSingleUnitRois(layout);

  for (const [key, baseRoi] of Object.entries(rois) as [RoiKey, RoiDef][]) {
    if (baseRoi.kind !== 'num') continue;
    const valStr = String(form[key] || '').replace(/\D/g, '');
    if (!valStr) continue;

    const { canvas: patch } = buildSingleUnitPatch(
      sourceCanvas,
      getAdjustedRoi(baseRoi, viewport, calibration),
      key,
      layout,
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
