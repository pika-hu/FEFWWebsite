import { SOURCE_HEIGHT, SOURCE_WIDTH } from '../data/rois';
import {
  UNIT_LIST_BASIC_COLS,
  UNIT_LIST_NAME_COL,
  UNIT_LIST_ROW_COUNT,
  UNIT_LIST_ROW_HEIGHT,
  UNIT_LIST_ROW_PITCH_Y,
  UNIT_LIST_ROW_START_Y,
  UNIT_LIST_STATUS_COLS,
  UNIT_LIST_TAB_BORDER_YS,
  UNIT_LIST_TAB_PILLS,
  UNIT_LIST_TABLE_LEFT,
  UNIT_LIST_TABLE_RIGHT,
  UNIT_LIST_TEXT_HEIGHT,
  UNIT_LIST_TEXT_OFFSET_Y,
  getColumnsForTab,
  type DetectedUnitListTab,
  type UnitListColumnDef,
  type UnitListTab,
} from '../data/unitListLayout';
import type {
  CalibrationSettings,
  DigitTemplateBank,
  StatKey,
  ViewportRect,
} from '../types/unit';
import { glyphBoxToNormalizedVec, segmentGlyphsFromPatch } from './digitTemplates';
import type { UnitListExtractionResult } from './unitListOcr';

export interface UnitListCellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AdaptivePatchResult {
  canvas: HTMLCanvasElement;
  inkPixels: number;
  isBoosted: boolean;
  strippedIndicatorCount: number;
}

export interface UnitListDebugCropItem {
  key: string;
  label: string;
  color: string;
  dataUrl: string;
  isBoosted: boolean;
  strippedIndicatorCount: number;
}

export type RowOverlayStatus = 'idle' | 'valid' | 'cached' | 'warn' | 'empty';

// Opaque portrait region inside each Unit List row (invariant to cursor highlight bar)
const PORTRAIT_X = 0.064;
const PORTRAIT_W = 0.044;
const PORTRAIT_OFFSET_Y = 0.005;
const PORTRAIT_H = 0.044;
const SIG_W = 16;
const SIG_H = 12;

let sharedSigCanvas: HTMLCanvasElement | null = null;

function getSigCanvas(): HTMLCanvasElement {
  if (!sharedSigCanvas) {
    sharedSigCanvas = document.createElement('canvas');
    sharedSigCanvas.width = SIG_W;
    sharedSigCanvas.height = SIG_H;
  }
  return sharedSigCanvas;
}

/**
 * Computes a compact 16x12 grayscale signature for a single row's character portrait.
 * Because the portrait is opaque, its signature is invariant to the cursor highlight bar
 * while changing dramatically whenever a different unit scrolls into that row.
 */
export function computeRowPortraitSignature(
  sourceCanvas: HTMLCanvasElement,
  rowIndex: number,
  viewport: ViewportRect,
  offsetY = 0,
): Uint8Array {
  const sigCanvas = getSigCanvas();
  const ctx = sigCanvas.getContext('2d', { willReadFrequently: true });
  const out = new Uint8Array(SIG_W * SIG_H);
  if (!ctx) return out;

  const baseY =
    UNIT_LIST_ROW_START_Y + rowIndex * UNIT_LIST_ROW_PITCH_Y + PORTRAIT_OFFSET_Y + offsetY;
  const sx = Math.round((viewport.x + PORTRAIT_X * viewport.w) * SOURCE_WIDTH);
  const sy = Math.round((viewport.y + baseY * viewport.h) * SOURCE_HEIGHT);
  const sw = Math.max(1, Math.round(PORTRAIT_W * viewport.w * SOURCE_WIDTH));
  const sh = Math.max(1, Math.round(PORTRAIT_H * viewport.h * SOURCE_HEIGHT));

  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, SIG_W, SIG_H);
  const data = ctx.getImageData(0, 0, SIG_W, SIG_H).data;
  for (let i = 0; i < SIG_W * SIG_H; i++) {
    const p = i * 4;
    out[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
  }
  return out;
}

export function computeAllRowPortraitSignatures(
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
  offsetY = 0,
): Uint8Array[] {
  const sigs: Uint8Array[] = [];
  for (let r = 0; r < UNIT_LIST_ROW_COUNT; r++) {
    sigs.push(computeRowPortraitSignature(sourceCanvas, r, viewport, offsetY));
  }
  return sigs;
}

export function portraitSignatureDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length === 0 || a.length !== b.length) return 255;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    total += Math.abs(a[i] - b[i]);
  }
  return total / a.length;
}

export function tablePortraitSignatureDiff(a: readonly Uint8Array[], b: readonly Uint8Array[]): number {
  if (a.length === 0 || a.length !== b.length) return 255;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    total += portraitSignatureDiff(a[i], b[i]);
  }
  return total / a.length;
}

export function matchesAnyPortraitSignature(
  sig: Uint8Array,
  seenList: readonly Uint8Array[],
  threshold = 8.5,
): boolean {
  for (const seen of seenList) {
    if (portraitSignatureDiff(sig, seen) <= threshold) return true;
  }
  return false;
}

export function getUnitListRowBounds(
  rowIndex: number,
  viewport: ViewportRect,
  offsetY = 0,
): { y: number; h: number } {
  const baseY = UNIT_LIST_ROW_START_Y + rowIndex * UNIT_LIST_ROW_PITCH_Y + offsetY;
  return {
    y: Math.max(0, Math.min(1, viewport.y + baseY * viewport.h)),
    h: UNIT_LIST_ROW_HEIGHT * viewport.h,
  };
}

export function getUnitListCellRect(
  col: UnitListColumnDef,
  rowIndex: number,
  viewport: ViewportRect,
  calibration: Pick<CalibrationSettings, 'offsetX' | 'offsetY'>,
): UnitListCellRect {
  const baseY =
    UNIT_LIST_ROW_START_Y +
    rowIndex * UNIT_LIST_ROW_PITCH_Y +
    UNIT_LIST_TEXT_OFFSET_Y +
    calibration.offsetY;

  return {
    x: Math.max(0, Math.min(1, viewport.x + (col.x + calibration.offsetX) * viewport.w)),
    y: Math.max(0, Math.min(1, viewport.y + baseY * viewport.h)),
    w: col.w * viewport.w,
    h: UNIT_LIST_TEXT_HEIGHT * viewport.h,
  };
}

/**
 * Detects which Unit List tab pill is active by comparing border luminance across the 4 tabs.
 * Active tab border averages ~61-63 vs ~30 for inactive tabs (~2x contrast, unaffected by text length).
 */
export function detectUnitListTab(
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
): DetectedUnitListTab {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || sourceCanvas.width === 0 || sourceCanvas.height === 0) return 'unknown';

  const scores: { tab: Exclude<DetectedUnitListTab, 'unknown'>; avg: number }[] = [];

  for (const [tab, pill] of Object.entries(UNIT_LIST_TAB_PILLS) as [
    Exclude<DetectedUnitListTab, 'unknown'>,
    { x1: number; x2: number; label: string },
  ][]) {
    const xStart = Math.round((viewport.x + pill.x1 * viewport.w) * SOURCE_WIDTH);
    const xEnd = Math.round((viewport.x + pill.x2 * viewport.w) * SOURCE_WIDTH);
    const w = Math.max(1, xEnd - xStart);

    let sum = 0;
    let count = 0;

    for (const fy of UNIT_LIST_TAB_BORDER_YS) {
      const y = Math.max(
        0,
        Math.min(SOURCE_HEIGHT - 1, Math.round((viewport.y + fy * viewport.h) * SOURCE_HEIGHT)),
      );
      const rowData = ctx.getImageData(xStart, y, w, 1).data;
      for (let i = 0; i < rowData.length; i += 16) {
        sum += (rowData[i] + rowData[i + 1] + rowData[i + 2]) / 3;
        count++;
      }
    }

    scores.push({ tab, avg: count > 0 ? sum / count : 0 });
  }

  scores.sort((a, b) => b.avg - a.avg);
  const top = scores[0];
  const medianInactive = scores[2]?.avg ?? 0;

  // Require a clear +12 luminance jump over the inactive tabs
  if (top && top.avg - medianInactive >= 12) {
    return top.tab;
  }

  return 'unknown';
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Builds a 3x upscaled, padded, binarized patch using local background-relative positive contrast.
 * Handles:
 * - Both dark teal normal rows and brighter olive highlighted cursor rows
 * - White, yellow (boosted), green, and red (debuffed) text while rejecting dark drop-shadows
 * - Automatic erasure of superscript ▲ / ▼ stat boost triangles (< 65% of max glyph height)
 */
export function buildAdaptiveCellPatch(
  sourceCanvas: HTMLCanvasElement,
  rect: UnitListCellRect,
  options: {
    contrastDelta?: number;
    stripSuperscripts?: boolean;
  } = {},
): AdaptivePatchResult {
  const scale = 3.0;
  const pad = 12;
  const delta = options.contrastDelta ?? 75;

  const sx = Math.round(rect.x * SOURCE_WIDTH);
  const sy = Math.round(rect.y * SOURCE_HEIGHT);
  const sw = Math.max(1, Math.round(rect.w * SOURCE_WIDTH));
  const sh = Math.max(1, Math.round(rect.h * SOURCE_HEIGHT));

  const scaledW = Math.max(1, Math.round(sw * scale));
  const scaledH = Math.max(1, Math.round(sh * scale));
  const outW = scaledW + pad * 2;
  const outH = scaledH + pad * 2;

  const patch = document.createElement('canvas');
  patch.width = outW;
  patch.height = outH;
  const ctx = patch.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { canvas: patch, inkPixels: 0, isBoosted: false, strippedIndicatorCount: 0 };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, pad, pad, scaledW, scaledH);

  const imgData = ctx.getImageData(pad, pad, scaledW, scaledH);
  const d = imgData.data;

  // Sample local background RGB from the top & bottom 2px border strips of the crop (median-filtered)
  const bgRs: number[] = [];
  const bgGs: number[] = [];
  const bgBs: number[] = [];
  const sampleYs = [0, 1, scaledH - 2, scaledH - 1].filter((y) => y >= 0 && y < scaledH);

  for (const y of sampleYs) {
    for (let x = 0; x < scaledW; x += 6) {
      const i = (y * scaledW + x) * 4;
      bgRs.push(d[i]);
      bgGs.push(d[i + 1]);
      bgBs.push(d[i + 2]);
    }
  }

  const bgR = median(bgRs);
  const bgG = median(bgGs);
  const bgB = median(bgBs);
  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const bgMax = Math.max(bgR, bgG, bgB);
  const channelDelta = delta * 1.45;

  let inkPixels = 0;
  let yellowScoreSum = 0;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxCh = Math.max(r, g, b);

    const isInk = lum - bgLum >= delta || maxCh - bgMax >= channelDelta;
    if (isInk) {
      inkPixels++;
      yellowScoreSum += (r + g) / 2 - b;
      d[i] = d[i + 1] = d[i + 2] = 0;
    } else {
      d[i] = d[i + 1] = d[i + 2] = 255;
    }
    d[i + 3] = 255;
  }

  ctx.putImageData(imgData, pad, pad);

  // Yellow boosted text has avg((R+G)/2 - B) ~105 vs ~18 for white cream text
  const avgYellowness = inkPixels > 0 ? yellowScoreSum / inkPixels : 0;
  const isBoosted = inkPixels > 30 && avgYellowness > 55;

  let strippedIndicatorCount = 0;
  if (options.stripSuperscripts && inkPixels > 0) {
    const boxes = segmentGlyphsFromPatch(patch, true);
    if (boxes.length > 1) {
      const maxH = Math.max(...boxes.map((b) => b.h));
      ctx.fillStyle = '#ffffff';
      for (const box of boxes) {
        // Superscript ▲ / ▼ indicators are ~45% of digit height (9px vs 20px at 1x)
        if (box.h < maxH * 0.65) {
          ctx.fillRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4);
          strippedIndicatorCount++;
        }
      }
    }
  }

  return { canvas: patch, inkPixels, isBoosted, strippedIndicatorCount };
}

/**
 * Checks whether a Unit List row has visible text ink in its Name cell (skips empty trailing rows).
 */
export function isUnitListRowPopulated(
  sourceCanvas: HTMLCanvasElement,
  rowIndex: number,
  viewport: ViewportRect,
  calibration: Pick<CalibrationSettings, 'offsetX' | 'offsetY'>,
  contrastDelta = 75,
): boolean {
  const nameRect = getUnitListCellRect(UNIT_LIST_NAME_COL, rowIndex, viewport, calibration);
  const { inkPixels } = buildAdaptiveCellPatch(sourceCanvas, nameRect, { contrastDelta });
  // At 3x upscale, even a 2-letter name like "Mu" has ~600+ ink pixels
  return inkPixels >= 250;
}

export function buildUnitListRowDebugCrops(
  sourceCanvas: HTMLCanvasElement,
  tab: UnitListTab,
  rowIndex: number,
  viewport: ViewportRect,
  calibration: Pick<CalibrationSettings, 'offsetX' | 'offsetY'>,
  contrastDelta = 75,
): UnitListDebugCropItem[] {
  const cols = getColumnsForTab(tab);
  return cols.map((col) => {
    const rect = getUnitListCellRect(col, rowIndex, viewport, calibration);
    const res = buildAdaptiveCellPatch(sourceCanvas, rect, {
      contrastDelta,
      stripSuperscripts: col.kind === 'num',
    });
    return {
      key: col.key,
      label: col.label,
      color: col.color,
      dataUrl: res.canvas.toDataURL('image/png'),
      isBoosted: res.isBoosted,
      strippedIndicatorCount: res.strippedIndicatorCount,
    };
  });
}

/**
 * Extracts custom digit template overrides (0-9) from cleanly segmented rows
 * in the current Unit List extraction (with yellow ▲ indicators stripped).
 */
export function autoExtractTemplatesFromUnitList(
  sourceCanvas: HTMLCanvasElement,
  extraction: UnitListExtractionResult,
  viewport: ViewportRect,
  calibration: Pick<CalibrationSettings, 'offsetX' | 'offsetY'>,
  contrastDelta: number,
  existingOverrides: DigitTemplateBank,
): { nextOverrides: DigitTemplateBank; capturedCount: number } {
  const nextOverrides: DigitTemplateBank = { ...existingOverrides };
  let capturedCount = 0;

  const harvestCell = (col: UnitListColumnDef, rowIndex: number, rawVal: number | null) => {
    if (rawVal === null || Number.isNaN(rawVal)) return;
    const valStr = String(rawVal).replace(/\D/g, '');
    if (!valStr) return;

    const { canvas } = buildAdaptiveCellPatch(
      sourceCanvas,
      getUnitListCellRect(col, rowIndex, viewport, calibration),
      { contrastDelta, stripSuperscripts: true },
    );
    const boxes = segmentGlyphsFromPatch(canvas);
    if (boxes.length !== valStr.length) return;

    for (let i = 0; i < valStr.length; i++) {
      const digit = valStr[i];
      if (!nextOverrides[digit]) {
        const { dataUrl } = glyphBoxToNormalizedVec(canvas, boxes[i]);
        if (dataUrl) {
          nextOverrides[digit] = dataUrl;
          capturedCount++;
        }
      }
    }
  };

  if (extraction.tab === 'status') {
    const hpCol = UNIT_LIST_STATUS_COLS[2];
    const lvCol = UNIT_LIST_STATUS_COLS[3];
    for (const row of extraction.rows) {
      if (row.empty || row.skipped) continue;
      harvestCell(hpCol, row.rowIndex, row.hp);
      harvestCell(lvCol, row.rowIndex, row.lv);
    }
  } else {
    const statCols = UNIT_LIST_BASIC_COLS.slice(1);
    for (const row of extraction.rows) {
      if (row.empty || row.skipped) continue;
      for (const col of statCols) {
        const key = col.key as StatKey | 'rating';
        const val = key === 'rating' ? row.rating : row.stats[key];
        harvestCell(col, row.rowIndex, val);
      }
    }
  }

  return { nextOverrides, capturedCount };
}

export function renderUnitListOverlay(
  previewCanvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  tab: UnitListTab,
  viewport: ViewportRect,
  calibration: Pick<CalibrationSettings, 'offsetX' | 'offsetY'>,
  showBoxes: boolean,
  selectedRow: number,
  rowStatuses: readonly RowOverlayStatus[],
  vpFirstPoint: { x: number; y: number } | null,
): void {
  const ctx = previewCanvas.getContext('2d');
  if (!ctx) return;

  if (previewCanvas.width !== SOURCE_WIDTH) previewCanvas.width = SOURCE_WIDTH;
  if (previewCanvas.height !== SOURCE_HEIGHT) previewCanvas.height = SOURCE_HEIGHT;
  ctx.drawImage(sourceCanvas, 0, 0);

  // Active viewport dashed border
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(
    viewport.x * SOURCE_WIDTH,
    viewport.y * SOURCE_HEIGHT,
    viewport.w * SOURCE_WIDTH,
    viewport.h * SOURCE_HEIGHT,
  );
  ctx.restore();

  if (vpFirstPoint) {
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(vpFirstPoint.x * SOURCE_WIDTH, vpFirstPoint.y * SOURCE_HEIGHT, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  if (!showBoxes) return;

  const cols = getColumnsForTab(tab);

  // Draw column header labels cleanly once above Row 0 (no cluttered 110-pill overlap)
  ctx.font = 'bold 17px Inter, sans-serif';
  const topRowRect = getUnitListCellRect(cols[0], 0, viewport, calibration);
  const headerPillY = Math.max(24, Math.round(topRowRect.y * SOURCE_HEIGHT) - 28);

  for (const col of cols) {
    const cellRect = getUnitListCellRect(col, 0, viewport, calibration);
    const rx = Math.round(cellRect.x * SOURCE_WIDTH);
    const textW = ctx.measureText(col.label).width;
    ctx.fillStyle = 'rgba(11, 20, 23, 0.9)';
    ctx.fillRect(rx, headerPillY - 18, textW + 10, 22);
    ctx.fillStyle = col.color;
    ctx.fillText(col.label, rx + 5, headerPillY - 1);
  }

  // Draw row outlines & cell boxes
  const tableLeftPx = Math.round((viewport.x + UNIT_LIST_TABLE_LEFT * viewport.w) * SOURCE_WIDTH);
  const tableWidthPx = Math.round(
    (UNIT_LIST_TABLE_RIGHT - UNIT_LIST_TABLE_LEFT) * viewport.w * SOURCE_WIDTH,
  );

  for (let r = 0; r < UNIT_LIST_ROW_COUNT; r++) {
    const rowBounds = getUnitListRowBounds(r, viewport, calibration.offsetY);
    const rowY = Math.round(rowBounds.y * SOURCE_HEIGHT);
    const rowH = Math.round(rowBounds.h * SOURCE_HEIGHT);
    const status = rowStatuses[r] ?? 'idle';
    const isSelected = r === selectedRow;

    // Subtle row status highlight
    if (isSelected) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(tableLeftPx, rowY, tableWidthPx, rowH);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.strokeRect(tableLeftPx, rowY, tableWidthPx, rowH);
    } else if (status === 'valid') {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(tableLeftPx, rowY, tableWidthPx, rowH);
    } else if (status === 'cached') {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
      ctx.fillRect(tableLeftPx, rowY, tableWidthPx, rowH);
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(tableLeftPx, rowY, tableWidthPx, rowH);
    } else if (status === 'warn') {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(tableLeftPx, rowY, tableWidthPx, rowH);
    }

    // Draw crisp individual cell boxes on the selected row, or lighter boxes on all rows
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    for (const col of cols) {
      const cell = getUnitListCellRect(col, r, viewport, calibration);
      ctx.strokeStyle = isSelected ? col.color : `${col.color}88`;
      ctx.strokeRect(
        Math.round(cell.x * SOURCE_WIDTH),
        Math.round(cell.y * SOURCE_HEIGHT),
        Math.round(cell.w * SOURCE_WIDTH),
        Math.round(cell.h * SOURCE_HEIGHT),
      );
    }
  }
}
