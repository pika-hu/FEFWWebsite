/// <reference lib="webworker" />

import { SOURCE_HEIGHT, SOURCE_WIDTH } from '../data/rois';
import {
  UNIT_LIST_BASIC_COLS,
  UNIT_LIST_NAME_COL,
  UNIT_LIST_PORTRAIT_H,
  UNIT_LIST_PORTRAIT_OFFSET_Y,
  UNIT_LIST_PORTRAIT_W,
  UNIT_LIST_PORTRAIT_X,
  UNIT_LIST_ROW_COUNT,
  UNIT_LIST_ROW_PITCH_Y,
  UNIT_LIST_ROW_START_Y,
  UNIT_LIST_STATUS_COLS,
  UNIT_LIST_TAB_BORDER_YS,
  UNIT_LIST_TAB_PILLS,
  UNIT_LIST_TEXT_HEIGHT,
  UNIT_LIST_TEXT_OFFSET_Y,
  type DetectedUnitListTab,
  type UnitListColumnDef,
  type UnitListTab,
} from '../data/unitListLayout';
import type { BoostedStatMap, DigitTemplateBank, StatKey, ViewportRect } from '../types/unit';

export type WorkerTabSelectionMode = 'auto' | UnitListTab;

export interface WorkerNumericCellResult {
  value: number | null;
  isBoosted: boolean;
  fallbackBlob?: Blob;
}

export interface WorkerStatusRowPayload {
  rowIndex: number;
  empty: boolean;
  skipped: boolean;
  portraitSig?: Uint8Array;
  portraitMatchedName?: string;
  nameBlob?: Blob;
  classBlob?: Blob;
  hp: WorkerNumericCellResult;
  lv: WorkerNumericCellResult;
}

export interface WorkerBasicRowPayload {
  rowIndex: number;
  empty: boolean;
  skipped: boolean;
  portraitSig?: Uint8Array;
  portraitMatchedName?: string;
  nameBlob?: Blob;
  stats: Record<StatKey, WorkerNumericCellResult>;
  rating: WorkerNumericCellResult;
  boostedStats: BoostedStatMap;
}

export type WorkerInboundMessage =
  | { type: 'init'; templates: DigitTemplateBank }
  | { type: 'reset-session' }
  | {
      type: 'bind-portraits';
      bindings: { sig: Uint8Array; name: string; tab: UnitListTab }[];
    }
  | {
      type: 'process-frame';
      requestId: number;
      frame: ImageBitmap | CanvasImageSource;
      tabMode: WorkerTabSelectionMode;
      viewport: ViewportRect;
      offsetX: number;
      offsetY: number;
      contrastDelta: number;
      forceCapture: boolean;
      skipSettleCheck?: boolean;
      useTemplates: boolean;
    };

export type WorkerOutboundMessage =
  | { type: 'ready' }
  | {
      type: 'frame-status';
      requestId: number;
      detectedTab: DetectedUnitListTab;
      status: 'scrolling' | 'waiting-settle' | 'settled' | 'all-recorded' | 'ignored-tab';
    }
  | {
      type: 'extracted';
      requestId: number;
      tab: 'status';
      detectedTab: DetectedUnitListTab;
      workerMs: number;
      rows: WorkerStatusRowPayload[];
    }
  | {
      type: 'extracted';
      requestId: number;
      tab: 'basic';
      detectedTab: DetectedUnitListTab;
      workerMs: number;
      rows: WorkerBasicRowPayload[];
    }
  | { type: 'error'; requestId?: number; message: string };

interface GlyphBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SIG_W = 16;
const SIG_H = 12;

// Persistent offscreen canvases inside the worker (zero reallocations)
const sourceCanvas = new OffscreenCanvas(SOURCE_WIDTH, SOURCE_HEIGHT);
const sourceCtx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
const sigCanvas = new OffscreenCanvas(SIG_W, SIG_H);
const sigCtx = sigCanvas.getContext('2d', { willReadFrequently: true })!;
const normCanvas = new OffscreenCanvas(16, 24);
const normCtx = normCanvas.getContext('2d', { willReadFrequently: true })!;

let decodedTemplates: Record<string, Float32Array> = {};
let prevSampleSigs: Uint8Array[] | null = null;
let lastScannedSigs: Uint8Array[] | null = null;
let lastScannedTab: UnitListTab | null = null;

// Ephemeral in-memory session caches (never persisted to disk -> immune to timeskip/gender changes)
const seenByTab: { status: Uint8Array[]; basic: Uint8Array[] } = {
  status: [],
  basic: [],
};
const portraitNameBindings: { sig: Uint8Array; name: string }[] = [];

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function sigDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length === 0 || a.length !== b.length) return 255;
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / a.length;
}

function tableDiff(a: readonly Uint8Array[], b: readonly Uint8Array[]): number {
  if (a.length === 0 || a.length !== b.length) return 255;
  let total = 0;
  for (let i = 0; i < a.length; i++) total += sigDiff(a[i], b[i]);
  return total / a.length;
}

function matchesAnySig(sig: Uint8Array, list: readonly Uint8Array[], threshold = 8.5): boolean {
  for (const item of list) {
    if (sigDiff(sig, item) <= threshold) return true;
  }
  return false;
}

function findBoundPortraitName(sig: Uint8Array, threshold = 8.0): string | undefined {
  let bestName: string | undefined;
  let bestDist = Infinity;
  for (const entry of portraitNameBindings) {
    const d = sigDiff(sig, entry.sig);
    if (d < bestDist) {
      bestDist = d;
      bestName = entry.name;
    }
  }
  return bestDist <= threshold ? bestName : undefined;
}

function normalizeZnccVector(vec: Float32Array): Float32Array {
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

async function decodeTemplates(templates: DigitTemplateBank): Promise<Record<string, Float32Array>> {
  const out: Record<string, Float32Array> = {};
  const entries = Object.entries(templates).filter(([, url]) => Boolean(url));

  await Promise.all(
    entries.map(async ([digit, dataUrl]) => {
      try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        normCtx.fillStyle = '#ffffff';
        normCtx.fillRect(0, 0, 16, 24);
        normCtx.drawImage(bmp, 0, 0, 16, 24);
        bmp.close();

        const d = normCtx.getImageData(0, 0, 16, 24).data;
        const vec = new Float32Array(16 * 24);
        for (let i = 0; i < 16 * 24; i++) {
          vec[i] = d[i * 4] < 128 ? 1.0 : 0.0;
        }
        out[digit] = normalizeZnccVector(vec);
      } catch {
        // Ignore malformed template
      }
    }),
  );

  return out;
}

function detectTab(viewport: ViewportRect): DetectedUnitListTab {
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
      const rowData = sourceCtx.getImageData(xStart, y, w, 1).data;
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
  return top && top.avg - medianInactive >= 12 ? top.tab : 'unknown';
}

function computePortraitSignatures(viewport: ViewportRect, offsetY: number): Uint8Array[] {
  const sigs: Uint8Array[] = [];
  for (let r = 0; r < UNIT_LIST_ROW_COUNT; r++) {
    const baseY =
      UNIT_LIST_ROW_START_Y + r * UNIT_LIST_ROW_PITCH_Y + UNIT_LIST_PORTRAIT_OFFSET_Y + offsetY;
    const sx = Math.round((viewport.x + UNIT_LIST_PORTRAIT_X * viewport.w) * SOURCE_WIDTH);
    const sy = Math.round((viewport.y + baseY * viewport.h) * SOURCE_HEIGHT);
    const sw = Math.max(1, Math.round(UNIT_LIST_PORTRAIT_W * viewport.w * SOURCE_WIDTH));
    const sh = Math.max(1, Math.round(UNIT_LIST_PORTRAIT_H * viewport.h * SOURCE_HEIGHT));

    sigCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, SIG_W, SIG_H);
    const data = sigCtx.getImageData(0, 0, SIG_W, SIG_H).data;
    const out = new Uint8Array(SIG_W * SIG_H);
    for (let i = 0; i < SIG_W * SIG_H; i++) {
      const p = i * 4;
      out[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
    }
    sigs.push(out);
  }
  return sigs;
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

function splitTouchingBox(
  box: GlyphBox,
  colInk: readonly number[],
  data: Uint8ClampedArray,
  w: number,
  h: number,
  depth = 0,
): GlyphBox[] {
  if (depth >= 3 || box.w / box.h <= 1.05) return [box];

  const searchStart = box.x + Math.max(8, Math.floor(box.w * 0.25));
  const searchEnd = box.x + Math.min(box.w - 8, Math.ceil(box.w * 0.75));
  if (searchEnd <= searchStart) return [box];

  let bestX = -1;
  let minInk = Infinity;
  const midX = box.x + box.w / 2;

  for (let x = searchStart; x <= searchEnd; x++) {
    const ink = colInk[x];
    if (ink < minInk || (ink === minInk && Math.abs(x - midX) < Math.abs(bestX - midX))) {
      minInk = ink;
      bestX = x;
    }
  }

  if (bestX < 0) return [box];
  const leftBox = buildTightBox(data, w, h, box.x, bestX);
  const rightBox = buildTightBox(data, w, h, bestX + 1, box.x + box.w);
  if (!leftBox || !rightBox) return [box];

  return [
    ...splitTouchingBox(leftBox, colInk, data, w, h, depth + 1),
    ...splitTouchingBox(rightBox, colInk, data, w, h, depth + 1),
  ];
}

function segmentGlyphs(patch: OffscreenCanvas, includeSmallBoxes = false): GlyphBox[] {
  const ctx = patch.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const { width: w, height: h } = patch;
  const data = ctx.getImageData(0, 0, w, h).data;

  const colInk = new Array<number>(w).fill(0);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (data[(y * w + x) * 4] < 128) colInk[x]++;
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
  if (inGlyph) {
    const box = buildTightBox(data, w, h, startX, w);
    if (box) rawBoxes.push(box);
  }

  const finalBoxes: GlyphBox[] = [];
  for (const box of rawBoxes) {
    finalBoxes.push(...splitTouchingBox(box, colInk, data, w, h));
  }

  if (includeSmallBoxes || finalBoxes.length === 0) {
    return finalBoxes;
  }

  // Reject short noise specks (superscript triangles, clipped label tips) and narrow border slivers
  const maxH = Math.max(...finalBoxes.map((b) => b.h));
  return finalBoxes.filter((box) => {
    if (box.h < maxH * 0.55) return false;
    const touchesEdge = box.x <= 12 || box.x + box.w >= w - 12;
    if (touchesEdge && box.w < maxH * 0.22) return false;
    return true;
  });
}

function dotProduct(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

function matchDigitsOnPatch(patch: OffscreenCanvas): number | null {
  const tplEntries = Object.entries(decodedTemplates);
  if (tplEntries.length === 0) return null;

  const boxes = segmentGlyphs(patch, false);
  if (boxes.length === 0) return null;

  let result = '';
  for (const box of boxes) {
    normCtx.fillStyle = '#ffffff';
    normCtx.fillRect(0, 0, 16, 24);
    normCtx.drawImage(patch, box.x, box.y, box.w, box.h, 0, 0, 16, 24);
    const d = normCtx.getImageData(0, 0, 16, 24).data;
    const rawVec = new Float32Array(16 * 24);
    for (let i = 0; i < 16 * 24; i++) rawVec[i] = d[i * 4] < 128 ? 1.0 : 0.0;
    const znccVec = normalizeZnccVector(rawVec);

    let bestDigit: string | null = null;
    let bestScore = -1;
    for (const [digit, tVec] of tplEntries) {
      const score = dotProduct(znccVec, tVec);
      if (score > bestScore) {
        bestScore = score;
        bestDigit = digit;
      }
    }

    if (bestScore < 0.50 || bestDigit === null) return null;
    result += bestDigit;
  }

  return result ? parseInt(result, 10) : null;
}

function buildAdaptivePatch(
  col: UnitListColumnDef,
  rowIndex: number,
  viewport: ViewportRect,
  offsetX: number,
  offsetY: number,
  contrastDelta: number,
  scale: number,
  stripSuperscripts: boolean,
): { canvas: OffscreenCanvas; inkPixels: number; isBoosted: boolean } {
  const pad = 10;
  const baseY = UNIT_LIST_ROW_START_Y + rowIndex * UNIT_LIST_ROW_PITCH_Y + UNIT_LIST_TEXT_OFFSET_Y + offsetY;
  const rx = Math.max(0, Math.min(1, viewport.x + (col.x + offsetX) * viewport.w));
  const ry = Math.max(0, Math.min(1, viewport.y + baseY * viewport.h));
  const rw = col.w * viewport.w;
  const rh = UNIT_LIST_TEXT_HEIGHT * viewport.h;

  const sx = Math.round(rx * SOURCE_WIDTH);
  const sy = Math.round(ry * SOURCE_HEIGHT);
  const sw = Math.max(1, Math.round(rw * SOURCE_WIDTH));
  const sh = Math.max(1, Math.round(rh * SOURCE_HEIGHT));

  const scaledW = Math.max(1, Math.round(sw * scale));
  const scaledH = Math.max(1, Math.round(sh * scale));
  const outW = scaledW + pad * 2;
  const outH = scaledH + pad * 2;

  const patch = new OffscreenCanvas(outW, outH);
  const ctx = patch.getContext('2d', { willReadFrequently: true })!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, pad, pad, scaledW, scaledH);

  const imgData = ctx.getImageData(pad, pad, scaledW, scaledH);
  const d = imgData.data;

  // Sample local background RGB from top & bottom borders (median-filtered)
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
  const channelDelta = contrastDelta * 1.45;

  let inkPixels = 0;
  let yellowScoreSum = 0;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxCh = Math.max(r, g, b);

    if (lum - bgLum >= contrastDelta || maxCh - bgMax >= channelDelta) {
      inkPixels++;
      yellowScoreSum += (r + g) / 2 - b;
      d[i] = d[i + 1] = d[i + 2] = 0;
    } else {
      d[i] = d[i + 1] = d[i + 2] = 255;
    }
    d[i + 3] = 255;
  }

  ctx.putImageData(imgData, pad, pad);

  const avgYellowness = inkPixels > 0 ? yellowScoreSum / inkPixels : 0;
  const isBoosted = inkPixels > 30 && avgYellowness > 55;

  if (stripSuperscripts && inkPixels > 0) {
    const boxes = segmentGlyphs(patch, true);
    if (boxes.length > 1) {
      const maxH = Math.max(...boxes.map((b) => b.h));
      ctx.fillStyle = '#ffffff';
      for (const box of boxes) {
        if (box.h < maxH * 0.65) {
          ctx.fillRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4);
        }
      }
    }
  }

  return { canvas: patch, inkPixels, isBoosted };
}

async function readNumericInWorker(
  col: UnitListColumnDef,
  rowIndex: number,
  viewport: ViewportRect,
  offsetX: number,
  offsetY: number,
  contrastDelta: number,
  useTemplates: boolean,
): Promise<WorkerNumericCellResult> {
  const { canvas, inkPixels, isBoosted } = buildAdaptivePatch(
    col,
    rowIndex,
    viewport,
    offsetX,
    offsetY,
    contrastDelta,
    3.0,
    true,
  );

  if (inkPixels < 20) {
    return { value: null, isBoosted };
  }

  if (useTemplates) {
    const matched = matchDigitsOnPatch(canvas);
    if (matched !== null && !Number.isNaN(matched)) {
      return { value: matched, isBoosted };
    }
  }

  const fallbackBlob = await canvas.convertToBlob({ type: 'image/png' });
  return { value: null, isBoosted, fallbackBlob };
}

function closeFrameSafely(frame: unknown): void {
  if (frame && typeof (frame as { close?: unknown }).close === 'function') {
    try {
      (frame as { close: () => void }).close();
    } catch {
      // Already closed
    }
  }
}

self.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;

  try {
    if (msg.type === 'init') {
      decodedTemplates = await decodeTemplates(msg.templates);
      const reply: WorkerOutboundMessage = { type: 'ready' };
      self.postMessage(reply);
      return;
    }

    if (msg.type === 'reset-session') {
      seenByTab.status = [];
      seenByTab.basic = [];
      portraitNameBindings.length = 0;
      prevSampleSigs = null;
      lastScannedSigs = null;
      lastScannedTab = null;
      return;
    }

    if (msg.type === 'bind-portraits') {
      for (const b of msg.bindings) {
        const tabSeen = seenByTab[b.tab];
        if (!matchesAnySig(b.sig, tabSeen, 8.5)) {
          tabSeen.push(b.sig);
        }
        const existingIdx = portraitNameBindings.findIndex((p) => sigDiff(p.sig, b.sig) <= 8.0);
        if (existingIdx >= 0) {
          portraitNameBindings[existingIdx] = { sig: b.sig, name: b.name };
        } else {
          portraitNameBindings.push({ sig: b.sig, name: b.name });
        }
      }
      return;
    }

    if (msg.type === 'process-frame') {
      const t0 = performance.now();
      try {
        sourceCtx.imageSmoothingEnabled = true;
        sourceCtx.imageSmoothingQuality = 'high';
        sourceCtx.drawImage(msg.frame, 0, 0, SOURCE_WIDTH, SOURCE_HEIGHT);
      } finally {
        // Immediately release GPU VideoFrame / ImageBitmap
        closeFrameSafely(msg.frame);
      }

      const detectedTab = detectTab(msg.viewport);
      let resolvedTab: UnitListTab | null = null;
      if (msg.tabMode === 'auto') {
        if (detectedTab === 'status' || detectedTab === 'basic') {
          resolvedTab = detectedTab;
        }
      } else {
        resolvedTab = msg.tabMode;
      }

      if (!resolvedTab) {
        prevSampleSigs = null;
        const reply: WorkerOutboundMessage = {
          type: 'frame-status',
          requestId: msg.requestId,
          detectedTab,
          status: 'ignored-tab',
        };
        self.postMessage(reply);
        return;
      }

      const currentSigs = computePortraitSignatures(msg.viewport, msg.offsetY);
      const skipSet = new Set<number>();

      if (!msg.forceCapture) {
        if (!msg.skipSettleCheck) {
          const prev = prevSampleSigs;
          prevSampleSigs = currentSigs;

          if (!prev) {
            const reply: WorkerOutboundMessage = {
              type: 'frame-status',
              requestId: msg.requestId,
              detectedTab,
              status: 'waiting-settle',
            };
            self.postMessage(reply);
            return;
          }

          if (tableDiff(currentSigs, prev) > 3.5) {
            const reply: WorkerOutboundMessage = {
              type: 'frame-status',
              requestId: msg.requestId,
              detectedTab,
              status: 'scrolling',
            };
            self.postMessage(reply);
            return;
          }

          const tabChanged = lastScannedTab !== resolvedTab;
          const tableChanged = !lastScannedSigs || tableDiff(currentSigs, lastScannedSigs) > 6.0;

          if (!tabChanged && !tableChanged) {
            const reply: WorkerOutboundMessage = {
              type: 'frame-status',
              requestId: msg.requestId,
              detectedTab,
              status: 'settled',
            };
            self.postMessage(reply);
            return;
          }
        }

        const seenList = seenByTab[resolvedTab];
        for (let r = 0; r < UNIT_LIST_ROW_COUNT; r++) {
          if (matchesAnySig(currentSigs[r], seenList, 8.5)) {
            skipSet.add(r);
          }
        }

        lastScannedSigs = currentSigs;
        lastScannedTab = resolvedTab;

        if (skipSet.size === UNIT_LIST_ROW_COUNT) {
          const reply: WorkerOutboundMessage = {
            type: 'frame-status',
            requestId: msg.requestId,
            detectedTab,
            status: 'all-recorded',
          };
          self.postMessage(reply);
          return;
        }
      } else {
        lastScannedSigs = currentSigs;
        lastScannedTab = resolvedTab;
      }

      // Extract all non-skipped rows completely off the main thread
      if (resolvedTab === 'status') {
        const classCol = UNIT_LIST_STATUS_COLS[1];
        const hpCol = UNIT_LIST_STATUS_COLS[2];
        const lvCol = UNIT_LIST_STATUS_COLS[3];
        const rows: WorkerStatusRowPayload[] = [];

        for (let r = 0; r < UNIT_LIST_ROW_COUNT; r++) {
          if (skipSet.has(r)) {
            rows.push({
              rowIndex: r,
              empty: false,
              skipped: true,
              hp: { value: null, isBoosted: false },
              lv: { value: null, isBoosted: false },
            });
            continue;
          }

          // 2x upscale for text gives crisp glyphs with ~55% fewer pixels for Tesseract
          const namePatch = buildAdaptivePatch(
            UNIT_LIST_NAME_COL,
            r,
            msg.viewport,
            msg.offsetX,
            msg.offsetY,
            msg.contrastDelta,
            2.0,
            false,
          );

          if (namePatch.inkPixels < 110) {
            rows.push({
              rowIndex: r,
              empty: true,
              skipped: false,
              hp: { value: null, isBoosted: false },
              lv: { value: null, isBoosted: false },
            });
            continue;
          }

          const sig = currentSigs[r];
          const portraitMatchedName = !msg.forceCapture ? findBoundPortraitName(sig, 8.0) : undefined;
          const nameBlob = portraitMatchedName
            ? undefined
            : await namePatch.canvas.convertToBlob({ type: 'image/png' });

          const classPatch = buildAdaptivePatch(
            classCol,
            r,
            msg.viewport,
            msg.offsetX,
            msg.offsetY,
            msg.contrastDelta,
            2.0,
            false,
          );
          const classBlob = await classPatch.canvas.convertToBlob({ type: 'image/png' });

          const hp = await readNumericInWorker(
            hpCol,
            r,
            msg.viewport,
            msg.offsetX,
            msg.offsetY,
            msg.contrastDelta,
            msg.useTemplates,
          );
          const lv = await readNumericInWorker(
            lvCol,
            r,
            msg.viewport,
            msg.offsetX,
            msg.offsetY,
            msg.contrastDelta,
            msg.useTemplates,
          );

          rows.push({
            rowIndex: r,
            empty: false,
            skipped: false,
            portraitSig: sig,
            portraitMatchedName,
            nameBlob,
            classBlob,
            hp,
            lv,
          });
        }

        const reply: WorkerOutboundMessage = {
          type: 'extracted',
          requestId: msg.requestId,
          tab: 'status',
          detectedTab,
          workerMs: Math.round(performance.now() - t0),
          rows,
        };
        self.postMessage(reply);
        return;
      }

      // Basic Stats tab
      const statCols = UNIT_LIST_BASIC_COLS.slice(1);
      const rows: WorkerBasicRowPayload[] = [];

      for (let r = 0; r < UNIT_LIST_ROW_COUNT; r++) {
        if (skipSet.has(r)) {
          rows.push({
            rowIndex: r,
            empty: false,
            skipped: true,
            stats: {
              str: { value: null, isBoosted: false },
              mag: { value: null, isBoosted: false },
              spd: { value: null, isBoosted: false },
              dex: { value: null, isBoosted: false },
              def: { value: null, isBoosted: false },
              res: { value: null, isBoosted: false },
              lck: { value: null, isBoosted: false },
              cha: { value: null, isBoosted: false },
            },
            rating: { value: null, isBoosted: false },
            boostedStats: {},
          });
          continue;
        }

        const namePatch = buildAdaptivePatch(
          UNIT_LIST_NAME_COL,
          r,
          msg.viewport,
          msg.offsetX,
          msg.offsetY,
          msg.contrastDelta,
          2.0,
          false,
        );

        if (namePatch.inkPixels < 110) {
          rows.push({
            rowIndex: r,
            empty: true,
            skipped: false,
            stats: {
              str: { value: null, isBoosted: false },
              mag: { value: null, isBoosted: false },
              spd: { value: null, isBoosted: false },
              dex: { value: null, isBoosted: false },
              def: { value: null, isBoosted: false },
              res: { value: null, isBoosted: false },
              lck: { value: null, isBoosted: false },
              cha: { value: null, isBoosted: false },
            },
            rating: { value: null, isBoosted: false },
            boostedStats: {},
          });
          continue;
        }

        const sig = currentSigs[r];
        const portraitMatchedName = !msg.forceCapture ? findBoundPortraitName(sig, 8.0) : undefined;
        const nameBlob = portraitMatchedName
          ? undefined
          : await namePatch.canvas.convertToBlob({ type: 'image/png' });

        const stats = {} as Record<StatKey, WorkerNumericCellResult>;
        const boostedStats: BoostedStatMap = {};
        let rating: WorkerNumericCellResult = { value: null, isBoosted: false };

        for (const col of statCols) {
          const cellRes = await readNumericInWorker(
            col,
            r,
            msg.viewport,
            msg.offsetX,
            msg.offsetY,
            msg.contrastDelta,
            msg.useTemplates,
          );
          const colKey = col.key as StatKey | 'rating';
          if (cellRes.isBoosted) boostedStats[colKey] = true;
          if (colKey === 'rating') {
            rating = cellRes;
          } else {
            stats[colKey] = cellRes;
          }
        }

        rows.push({
          rowIndex: r,
          empty: false,
          skipped: false,
          portraitSig: sig,
          portraitMatchedName,
          nameBlob,
          stats,
          rating,
          boostedStats,
        });
      }

      const reply: WorkerOutboundMessage = {
        type: 'extracted',
        requestId: msg.requestId,
        tab: 'basic',
        detectedTab,
        workerMs: Math.round(performance.now() - t0),
        rows,
      };
      self.postMessage(reply);
    }
  } catch (err) {
    const reply: WorkerOutboundMessage = {
      type: 'error',
      requestId: msg.type === 'process-frame' ? msg.requestId : undefined,
      message: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(reply);
  }
};
