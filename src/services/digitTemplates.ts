import { getSingleUnitRois, STAT_KEYS, STAT_LABELS } from '../data/rois';
import defaultDigitTemplatesJson from '../templates/digits.json';
import type {
  CalibrationSettings,
  DigitTemplateBank,
  RoiDef,
  RoiKey,
  SingleUnitLayout,
  StatKey,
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
 * automatic valley-splitting for touching digits on scaled/compressed streams
 * and filtering for short noise specks or clipped border slivers.
 */
export function segmentGlyphsFromPatch(
  patchCanvas: HTMLCanvasElement,
  includeSmallBoxes = false,
): GlyphBox[] {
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

  if (includeSmallBoxes || finalBoxes.length === 0) {
    return finalBoxes;
  }

  // Reject short noise specks (clipped label tails, superscript triangles) & thin border slivers
  const maxH = Math.max(...finalBoxes.map((b) => b.h));
  return finalBoxes.filter((box) => {
    if (box.h < maxH * 0.55) return false;
    const touchesEdge = box.x <= 14 || box.x + box.w >= w - 14;
    if (touchesEdge && box.w < maxH * 0.22) return false;
    return true;
  });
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

export function normalizeZnccVector(vec: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += vec[i];
  const mean = sum / vec.length;
  const out = new Float32Array(vec.length);
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const d = vec[i] - mean;
    out[i] = d;
    normSq += d * d;
  }
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < out.length; i++) out[i] /= norm;
  }
  return out;
}

export function znccDot(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return dot;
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
              tplVectors[k] = normalizeZnccVector(vec);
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

export interface DigitMatchCandidate {
  bestDigit: string;
  bestScore: number;
  secondDigit: string | null;
  secondScore: number;
  margin: number;
}

export interface NumberMatchAlternative {
  value: number;
  score: number;
  margin: number;
}

export interface NumberTemplateMatchResult {
  value: number | null;
  digits: DigitMatchCandidate[];
  minScore: number;
  minMargin: number;
  alternatives: NumberMatchAlternative[];
}

export interface FieldOcrMeta {
  usedFallback: boolean;
  minScore: number;
  minMargin: number;
  alternatives: NumberMatchAlternative[];
}

export interface ChecksumFixSuggestion {
  field: StatKey | 'rating';
  label: string;
  fromValue: number;
  toValue: number;
  reason: string;
}

export async function matchNumberWithDetails(
  patchCanvas: HTMLCanvasElement,
  templates: DigitTemplateBank,
  preDecodedVectors?: Record<string, Float32Array>,
): Promise<NumberTemplateMatchResult> {
  const empty: NumberTemplateMatchResult = {
    value: null,
    digits: [],
    minScore: 0,
    minMargin: 0,
    alternatives: [],
  };

  const tplVectors = preDecodedVectors ?? (await decodeTemplateVectors(templates));
  const tplEntries = Object.entries(tplVectors);
  if (tplEntries.length === 0) return empty;

  const boxes = segmentGlyphsFromPatch(patchCanvas, false);
  if (boxes.length === 0) return empty;

  const digits: DigitMatchCandidate[] = [];
  let result = '';
  let minScore = 1;
  let minMargin = 1;

  for (const box of boxes) {
    const { vec } = glyphBoxToNormalizedVec(patchCanvas, box);
    const znccVec = normalizeZnccVector(vec);

    let bestDigit: string | null = null;
    let bestScore = -1;
    let secondDigit: string | null = null;
    let secondScore = -1;

    for (const [digit, tVec] of tplEntries) {
      const score = znccDot(znccVec, tVec);
      if (score > bestScore) {
        secondScore = bestScore;
        secondDigit = bestDigit;
        bestScore = score;
        bestDigit = digit;
      } else if (score > secondScore) {
        secondScore = score;
        secondDigit = digit;
      }
    }

    // Require solid ZNCC correlation (>= 0.50); otherwise let Tesseract handle it
    if (bestScore < 0.50 || bestDigit === null) return empty;

    const margin = bestScore - Math.max(0, secondScore);
    if (bestScore < minScore) minScore = bestScore;
    if (margin < minMargin) minMargin = margin;

    digits.push({ bestDigit, bestScore, secondDigit, secondScore, margin });
    result += bestDigit;
  }

  const parsedValue = result ? parseInt(result, 10) : null;
  if (parsedValue === null || Number.isNaN(parsedValue)) return empty;

  // Build single-digit runner-up alternatives for checksum-guided review suggestions
  const alternatives: NumberMatchAlternative[] = [];
  const seenValues = new Set<number>([parsedValue]);
  for (let i = 0; i < digits.length; i++) {
    const d = digits[i];
    if (d.secondDigit !== null && d.secondScore >= 0.30) {
      const altStr = result.slice(0, i) + d.secondDigit + result.slice(i + 1);
      const altVal = parseInt(altStr, 10);
      if (!Number.isNaN(altVal) && !seenValues.has(altVal)) {
        seenValues.add(altVal);
        alternatives.push({
          value: altVal,
          score: d.secondScore,
          margin: d.margin,
        });
      }
    }
  }
  alternatives.sort((a, b) => a.margin - b.margin || b.score - a.score);

  return {
    value: parsedValue,
    digits,
    minScore,
    minMargin,
    alternatives,
  };
}

export async function matchNumberWithTemplates(
  patchCanvas: HTMLCanvasElement,
  templates: DigitTemplateBank,
  preDecodedVectors?: Record<string, Float32Array>,
): Promise<number | null> {
  const res = await matchNumberWithDetails(patchCanvas, templates, preDecodedVectors);
  return res.value;
}

const OCR_DIGIT_CONFUSIONS: Readonly<Record<string, readonly string[]>> = {
  '0': ['8', '6', '9'],
  '1': ['7', '4'],
  '2': ['7', '3'],
  '3': ['8', '5', '9'],
  '4': ['9', '1'],
  '5': ['8', '6', '3'],
  '6': ['8', '5', '0'],
  '7': ['1', '2'],
  '8': ['5', '6', '3', '0', '9'],
  '9': ['8', '0', '4', '3'],
};

function getFieldLabel(field: StatKey | 'rating'): string {
  return field === 'rating' ? 'Rating' : STAT_LABELS[field];
}

/**
 * When Sum !== Rating, checks whether swapping a single stat (or Rating) to a runner-up
 * template candidate — or a classic single-digit OCR confusion on a Tesseract fallback field —
 * uniquely resolves the checksum. Returns null if already valid or if candidates are ambiguous.
 */
export function findChecksumFixSuggestion(
  form: UnitFormState,
  fieldMeta: Partial<Record<StatKey | 'rating', FieldOcrMeta>>,
): ChecksumFixSuggestion | null {
  const rating = parseInt(form.rating, 10) || 0;
  const statValues: Record<StatKey, number> = {} as Record<StatKey, number>;
  let sum = 0;
  for (const k of STAT_KEYS) {
    const val = parseInt(form[k], 10) || 0;
    statValues[k] = val;
    sum += val;
  }

  if (rating <= 0 || sum === rating) return null;

  const diff = sum - rating; // Positive means stats sum too high (need stat - diff or rating + diff)
  const fields: ReadonlyArray<StatKey | 'rating'> = [...STAT_KEYS, 'rating'];

  // Tier 1: Direct runner-up candidates from ZNCC template matching
  const templateCandidates: Array<ChecksumFixSuggestion & { rankScore: number }> = [];

  for (const field of fields) {
    const meta = fieldMeta[field];
    if (!meta || meta.alternatives.length === 0) continue;
    const currentVal = field === 'rating' ? rating : statValues[field];
    const neededVal = field === 'rating' ? currentVal + diff : currentVal - diff;
    if (neededVal < 0 || (field !== 'rating' && neededVal > 99) || neededVal === currentVal) continue;

    const hit = meta.alternatives.find((a) => a.value === neededVal);
    if (hit) {
      templateCandidates.push({
        field,
        label: getFieldLabel(field),
        fromValue: currentVal,
        toValue: neededVal,
        reason: `Runner-up template match (${Math.round(hit.score * 100)}% ZNCC)`,
        rankScore: hit.score - hit.margin,
      });
    }
  }

  if (templateCandidates.length === 1) {
    const { rankScore: _unused, ...suggestion } = templateCandidates[0];
    return suggestion;
  }
  if (templateCandidates.length > 1) {
    templateCandidates.sort((a, b) => b.rankScore - a.rankScore);
    if (templateCandidates[0].rankScore - templateCandidates[1].rankScore >= 0.12) {
      const { rankScore: _unused, ...suggestion } = templateCandidates[0];
      return suggestion;
    }
    return null;
  }

  // Tier 2: Single-digit classic OCR confusion ONLY on fields that fell back to Tesseract
  const fallbackCandidates: ChecksumFixSuggestion[] = [];
  for (const field of fields) {
    const meta = fieldMeta[field];
    if (!meta?.usedFallback) continue;
    const currentVal = field === 'rating' ? rating : statValues[field];
    const neededVal = field === 'rating' ? currentVal + diff : currentVal - diff;
    if (neededVal < 0 || (field !== 'rating' && neededVal > 99) || neededVal === currentVal) continue;

    const curStr = String(currentVal);
    const needStr = String(neededVal);
    if (curStr.length !== needStr.length) continue;

    let diffIdx = -1;
    let diffCount = 0;
    for (let i = 0; i < curStr.length; i++) {
      if (curStr[i] !== needStr[i]) {
        diffIdx = i;
        diffCount++;
      }
    }
    if (
      diffCount === 1 &&
      diffIdx >= 0 &&
      OCR_DIGIT_CONFUSIONS[curStr[diffIdx]]?.includes(needStr[diffIdx])
    ) {
      fallbackCandidates.push({
        field,
        label: getFieldLabel(field),
        fromValue: currentVal,
        toValue: neededVal,
        reason: 'Tesseract fallback single-digit confusion',
      });
    }
  }

  return fallbackCandidates.length === 1 ? fallbackCandidates[0] : null;
}

/**
 * Identifies specific fields to highlight in amber during checksum mismatch review
 * (either the suggested fix, a Tesseract fallback field, or a low-margin template match).
 */
export function getSuspectFields(
  fieldMeta: Partial<Record<StatKey | 'rating', FieldOcrMeta>>,
  suggestion: ChecksumFixSuggestion | null,
): Partial<Record<StatKey | 'rating', string>> {
  const suspects: Partial<Record<StatKey | 'rating', string>> = {};

  if (suggestion) {
    suspects[suggestion.field] = `Suggested fix: ${suggestion.fromValue} → ${suggestion.toValue} (${suggestion.reason})`;
  }

  for (const [key, meta] of Object.entries(fieldMeta) as Array<[StatKey | 'rating', FieldOcrMeta | undefined]>) {
    if (!meta || suspects[key]) continue;
    if (meta.usedFallback) {
      suspects[key] = 'Read via Tesseract fallback — verify digits';
    } else if (meta.minMargin < 0.08 || meta.minScore < 0.62) {
      suspects[key] = `Narrow template margin (${Math.round(meta.minScore * 100)}% ZNCC) — verify digits`;
    }
  }

  return suspects;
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
