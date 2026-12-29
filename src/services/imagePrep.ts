import { getSingleUnitRois, SOURCE_HEIGHT, SOURCE_WIDTH } from '../data/rois';
import type {
  CalibrationSettings,
  RoiDef,
  RoiKey,
  SingleUnitLayout,
  ViewportRect,
} from '../types/unit';

export interface DebugCropItem {
  key: RoiKey;
  label: string;
  color: string;
  dataUrl: string;
  isBoosted?: boolean;
}

export interface SingleUnitPatchResult {
  canvas: HTMLCanvasElement;
  isBoosted: boolean;
  strippedIndicatorCount: number;
}

export function getAdjustedRoi(
  roi: RoiDef,
  viewport: ViewportRect,
  calibration: CalibrationSettings,
): RoiDef {
  return {
    ...roi,
    x: Math.max(0, Math.min(1, viewport.x + (roi.x + calibration.offsetX) * viewport.w)),
    y: Math.max(0, Math.min(1, viewport.y + (roi.y + calibration.offsetY) * viewport.h)),
    w: roi.w * viewport.w,
    h: roi.h * viewport.h,
  };
}

export function drawNormalizedSource(
  sourceCanvas: HTMLCanvasElement,
  imageSource: CanvasImageSource,
): void {
  if (sourceCanvas.width !== SOURCE_WIDTH) sourceCanvas.width = SOURCE_WIDTH;
  if (sourceCanvas.height !== SOURCE_HEIGHT) sourceCanvas.height = SOURCE_HEIGHT;
  const ctx = sourceCanvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imageSource, 0, 0, SOURCE_WIDTH, SOURCE_HEIGHT);
}

/**
 * Decodes an image File and draws it normalized to 1920x1080 on targetCanvas.
 * Uses createImageBitmap when available (fast, no base64 memory bloat) and closes it immediately.
 */
export async function loadFileToNormalizedCanvas(
  file: File,
  targetCanvas: HTMLCanvasElement,
): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(file);
    try {
      drawNormalizedSource(targetCanvas, bmp);
      return { width: bmp.width, height: bmp.height };
    } finally {
      bmp.close();
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.onload = (ev) => {
      const result = ev.target?.result;
      if (typeof result !== 'string') {
        reject(new Error(`Invalid image data for ${file.name}`));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error(`Failed to decode ${file.name}`));
      img.onload = () => {
        drawNormalizedSource(targetCanvas, img);
        resolve({ width: img.width, height: img.height });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function renderOverlayToCanvas(
  previewCanvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
  calibration: CalibrationSettings,
  showBoxes: boolean,
  vpFirstPoint: { x: number; y: number } | null,
  layout: SingleUnitLayout = 'view-status',
): void {
  const ctx = previewCanvas.getContext('2d');
  if (!ctx) return;

  if (previewCanvas.width !== SOURCE_WIDTH) previewCanvas.width = SOURCE_WIDTH;
  if (previewCanvas.height !== SOURCE_HEIGHT) previewCanvas.height = SOURCE_HEIGHT;
  ctx.drawImage(sourceCanvas, 0, 0);

  // Draw active viewport dashed outline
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

  // Draw first corner dot during 2-click manual calibration
  if (vpFirstPoint) {
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(vpFirstPoint.x * SOURCE_WIDTH, vpFirstPoint.y * SOURCE_HEIGHT, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  if (!showBoxes) return;

  ctx.lineWidth = 3;
  ctx.font = 'bold 18px Inter, sans-serif';

  const rois = getSingleUnitRois(layout);
  for (const baseRoi of Object.values(rois)) {
    const roi = getAdjustedRoi(baseRoi, viewport, calibration);
    const rx = Math.round(roi.x * SOURCE_WIDTH);
    const ry = Math.round(roi.y * SOURCE_HEIGHT);
    const rw = Math.round(roi.w * SOURCE_WIDTH);
    const rh = Math.round(roi.h * SOURCE_HEIGHT);

    ctx.strokeStyle = roi.color;
    ctx.strokeRect(rx, ry, rw, rh);

    // Subtle label pill above box
    const tag = roi.label;
    const textW = ctx.measureText(tag).width;
    ctx.fillStyle = 'rgba(11, 20, 23, 0.85)';
    ctx.fillRect(rx, ry - 20, textW + 8, 18);
    ctx.fillStyle = roi.color;
    ctx.fillText(tag, rx + 4, ry - 6);
  }
}

function sampleRegionBrightness(
  ctx: CanvasRenderingContext2D,
  viewport: ViewportRect,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): { avgLum: number; whiteRatio: number } {
  const x = Math.max(0, Math.min(SOURCE_WIDTH - 1, Math.round((viewport.x + rx * viewport.w) * SOURCE_WIDTH)));
  const y = Math.max(0, Math.min(SOURCE_HEIGHT - 1, Math.round((viewport.y + ry * viewport.h) * SOURCE_HEIGHT)));
  const w = Math.max(1, Math.min(SOURCE_WIDTH - x, Math.round(rw * viewport.w * SOURCE_WIDTH)));
  const h = Math.max(1, Math.min(SOURCE_HEIGHT - y, Math.round(rh * viewport.h * SOURCE_HEIGHT)));

  const data = ctx.getImageData(x, y, w, h).data;
  let lumSum = 0;
  let whiteCount = 0;
  let count = 0;

  for (let py = 0; py < h; py += 2) {
    for (let px = 0; px < w; px += 2) {
      const i = (py * w + px) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      lumSum += lum;
      if (lum >= 155 && sat <= 65) whiteCount++;
      count++;
    }
  }

  return count > 0
    ? { avgLum: lumSum / count, whiteRatio: whiteCount / count }
    : { avgLum: 0, whiteRatio: 0 };
}

/**
 * Auto-detects whether a 16:9 single-unit frame is the full-screen Stats screen
 * or a View Status / Merge Causality screen by checking the symmetric bright white
 * L / R header button pills flanking the centered unit name bar on the Stats screen.
 */
export function detectSingleUnitLayout(
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
): SingleUnitLayout {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || sourceCanvas.width === 0 || sourceCanvas.height === 0) return 'view-status';

  const leftBtn = sampleRegionBrightness(ctx, viewport, 0.303, 0.105, 0.024, 0.025);
  const rightBtn = sampleRegionBrightness(ctx, viewport, 0.673, 0.105, 0.024, 0.025);
  const leftGap = sampleRegionBrightness(ctx, viewport, 0.328, 0.105, 0.015, 0.025);
  const rightGap = sampleRegionBrightness(ctx, viewport, 0.656, 0.105, 0.015, 0.025);

  const isStatsScreen =
    leftBtn.whiteRatio >= 0.22 &&
    rightBtn.whiteRatio >= 0.22 &&
    leftBtn.avgLum - leftGap.avgLum >= 45 &&
    rightBtn.avgLum - rightGap.avgLum >= 45 &&
    leftGap.avgLum <= 95 &&
    rightGap.avgLum <= 95;

  return isStatsScreen ? 'stats' : 'view-status';
}

function medianValue(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Erases small superscript ▲ / ▼ stat boost triangles (< 65% of max glyph height)
 * from a binarized patch (black glyphs on white background).
 */
function stripSuperscriptIndicators(patch: HTMLCanvasElement): number {
  const ctx = patch.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0;

  const { width: w, height: h } = patch;
  const data = ctx.getImageData(0, 0, w, h).data;

  const colInk = new Array<number>(w).fill(0);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (data[(y * w + x) * 4] < 128) colInk[x]++;
    }
  }

  const boxes: Array<{ x: number; y: number; w: number; h: number }> = [];
  let inGlyph = false;
  let startX = 0;

  const pushBox = (xStart: number, xEnd: number) => {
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
    if (bottom >= top && right >= left && right - left + 1 >= 6) {
      boxes.push({ x: left, y: top, w: right - left + 1, h: bottom - top + 1 });
    }
  };

  for (let x = 0; x < w; x++) {
    if (colInk[x] > 2 && !inGlyph) {
      inGlyph = true;
      startX = x;
    } else if (colInk[x] <= 2 && inGlyph) {
      inGlyph = false;
      pushBox(startX, x);
    }
  }
  if (inGlyph) pushBox(startX, w);

  if (boxes.length <= 1) return 0;

  const maxH = Math.max(...boxes.map((b) => b.h));
  let stripped = 0;
  ctx.fillStyle = '#ffffff';
  for (const box of boxes) {
    if (box.h < maxH * 0.65) {
      ctx.fillRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4);
      stripped++;
    }
  }
  return stripped;
}

function buildAdaptiveStatsPatch(
  sourceCanvas: HTMLCanvasElement,
  roi: RoiDef,
  options: {
    contrastDelta: number;
    useChannelBoost: boolean;
    stripSuperscripts: boolean;
    detectYellowBoost: boolean;
    filterDimGlyphs?: boolean;
  },
): { canvas: HTMLCanvasElement; inkPixels: number; isBoosted: boolean; strippedIndicatorCount: number } {
  const scale = 3.0;
  const pad = 12;
  const sx = Math.round(roi.x * SOURCE_WIDTH);
  const sy = Math.round(roi.y * SOURCE_HEIGHT);
  const sw = Math.max(1, Math.round(roi.w * SOURCE_WIDTH));
  const sh = Math.max(1, Math.round(roi.h * SOURCE_HEIGHT));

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

  const bgR = medianValue(bgRs);
  const bgG = medianValue(bgGs);
  const bgB = medianValue(bgBs);
  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const bgMax = Math.max(bgR, bgG, bgB);
  const channelDelta = options.contrastDelta * 1.45;

  const colInk = options.filterDimGlyphs ? new Int32Array(scaledW) : null;
  const colPeakContrast = options.filterDimGlyphs ? new Float32Array(scaledW) : null;

  let inkPixels = 0;
  let yellowScoreSum = 0;

  for (let y = 0; y < scaledH; y++) {
    for (let x = 0; x < scaledW; x++) {
      const i = (y * scaledW + x) * 4;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxCh = Math.max(r, g, b);
      const lumContrast = lum - bgLum;

      const isInk =
        lumContrast >= options.contrastDelta ||
        (options.useChannelBoost && maxCh - bgMax >= channelDelta);

      if (isInk) {
        inkPixels++;
        yellowScoreSum += (r + g) / 2 - b;
        if (colInk && colPeakContrast) {
          colInk[x]++;
          if (lumContrast > colPeakContrast[x]) {
            colPeakContrast[x] = lumContrast;
          }
        }
        d[i] = d[i + 1] = d[i + 2] = 0;
      } else {
        d[i] = d[i + 1] = d[i + 2] = 255;
      }
      d[i + 3] = 255;
    }
  }

  ctx.putImageData(imgData, pad, pad);

  // Two-pass relative-peak filtering: keep full crisp strokes for bright name glyphs while
  // cleanly erasing dimmer gray-teal epithet/title glyphs relative to the crop's brightest glyphs.
  if (options.filterDimGlyphs && colInk && colPeakContrast && inkPixels > 0) {
    const runs: Array<{ xStart: number; xEnd: number; ink: number; peak: number }> = [];
    let inRun = false;
    let runStart = 0;
    let runInk = 0;
    let runPeak = 0;

    for (let x = 0; x < scaledW; x++) {
      if (colInk[x] > 0) {
        if (!inRun) {
          inRun = true;
          runStart = x;
          runInk = 0;
          runPeak = 0;
        }
        runInk += colInk[x];
        if (colPeakContrast[x] > runPeak) runPeak = colPeakContrast[x];
      } else if (inRun) {
        inRun = false;
        runs.push({ xStart: runStart, xEnd: x, ink: runInk, peak: runPeak });
      }
    }
    if (inRun) {
      runs.push({ xStart: runStart, xEnd: scaledW, ink: runInk, peak: runPeak });
    }

    const significantPeaks = runs
      .filter((r) => r.ink >= 24)
      .map((r) => r.peak)
      .sort((a, b) => b - a);

    // Use 2nd-brightest glyph peak when available so a single stray bright speck can't skew the cutoff
    const refPeak =
      significantPeaks.length >= 2
        ? significantPeaks[1]
        : (significantPeaks[0] ?? 0);

    if (refPeak > 0) {
      const dimCutoff = refPeak * 0.82;
      ctx.fillStyle = '#ffffff';
      for (const run of runs) {
        if (run.peak < dimCutoff) {
          ctx.fillRect(
            pad + run.xStart - 1,
            pad,
            run.xEnd - run.xStart + 2,
            scaledH,
          );
          inkPixels = Math.max(0, inkPixels - run.ink);
        }
      }
    }
  }

  const avgYellowness = inkPixels > 0 ? yellowScoreSum / inkPixels : 0;
  const isBoosted = options.detectYellowBoost && inkPixels > 30 && avgYellowness > 55;
  const strippedIndicatorCount =
    options.stripSuperscripts && inkPixels > 0 ? stripSuperscriptIndicators(patch) : 0;

  return { canvas: patch, inkPixels, isBoosted, strippedIndicatorCount };
}

export function buildSingleUnitPatch(
  sourceCanvas: HTMLCanvasElement,
  roi: RoiDef,
  key: RoiKey,
  layout: SingleUnitLayout,
  threshold: number,
): SingleUnitPatchResult {
  if (layout !== 'stats') {
    return {
      canvas: buildPreprocessedPatch(sourceCanvas, roi, threshold),
      isBoosted: false,
      strippedIndicatorCount: 0,
    };
  }

  const baseDelta = Math.max(40, Math.min(130, Math.round(75 + (threshold - 148) * 0.5)));

  if (key === 'name') {
    // Pass 1 binarizes at normal adaptive contrast for crisp strokes;
    // Pass 2 erases dimmer epithet/title glyphs relative to the crop's brightest name glyphs.
    const res = buildAdaptiveStatsPatch(sourceCanvas, roi, {
      contrastDelta: baseDelta,
      useChannelBoost: false,
      stripSuperscripts: false,
      detectYellowBoost: false,
      filterDimGlyphs: true,
    });
    return {
      canvas: res.canvas,
      isBoosted: false,
      strippedIndicatorCount: 0,
    };
  }

  const res = buildAdaptiveStatsPatch(sourceCanvas, roi, {
    contrastDelta: baseDelta,
    useChannelBoost: true,
    stripSuperscripts: roi.kind === 'num',
    detectYellowBoost: roi.kind === 'num' && key !== 'lv' && key !== 'hp',
  });

  return {
    canvas: res.canvas,
    isBoosted: res.isBoosted,
    strippedIndicatorCount: res.strippedIndicatorCount,
  };
}

export function buildPreprocessedPatch(
  sourceCanvas: HTMLCanvasElement,
  roi: RoiDef,
  threshold: number,
): HTMLCanvasElement {
  const scale = 3.0; // 3x upscale makes serif digits & letters crisp for Tesseract
  const pad = 12;    // White border padding helps Tesseract page segmentation
  const sx = Math.round(roi.x * SOURCE_WIDTH);
  const sy = Math.round(roi.y * SOURCE_HEIGHT);
  const sw = Math.round(roi.w * SOURCE_WIDTH);
  const sh = Math.round(roi.h * SOURCE_HEIGHT);

  const scaledW = Math.max(1, Math.round(sw * scale));
  const scaledH = Math.max(1, Math.round(sh * scale));
  const outW = scaledW + pad * 2;
  const outH = scaledH + pad * 2;

  const patch = document.createElement('canvas');
  patch.width = outW;
  patch.height = outH;
  const ctx = patch.getContext('2d');
  if (!ctx) return patch;

  // Fill pure white border background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, pad, pad, scaledW, scaledH);

  // Convert light cream/white game font on dark teal UI into pure black on white
  const cutoff = threshold || 148;
  const imgData = ctx.getImageData(pad, pad, scaledW, scaledH);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const bin = lum >= cutoff ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = bin;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, pad, pad);
  return patch;
}

export function buildDebugCropItems(
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
  calibration: CalibrationSettings,
  layout: SingleUnitLayout = 'view-status',
): DebugCropItem[] {
  const rois = getSingleUnitRois(layout);
  return (Object.entries(rois) as [RoiKey, RoiDef][]).map(([key, baseRoi]) => {
    const roi = getAdjustedRoi(baseRoi, viewport, calibration);
    const { canvas, isBoosted } = buildSingleUnitPatch(
      sourceCanvas,
      roi,
      key,
      layout,
      calibration.threshold,
    );
    return {
      key,
      label: roi.label,
      color: roi.color,
      dataUrl: canvas.toDataURL('image/png'),
      isBoosted,
    };
  });
}

export function computeFrameSignature(
  sourceCanvas: HTMLCanvasElement,
  diffCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
  layout: SingleUnitLayout = 'view-status',
): Uint8ClampedArray {
  const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true });
  if (!diffCtx) return new Uint8ClampedArray();

  // Focus tightly on the Character Name & Portrait area so switching units triggers a strong diff
  const sx =
    layout === 'stats'
      ? (viewport.x + 0.20 * viewport.w) * SOURCE_WIDTH
      : (viewport.x + 0.07 * viewport.w) * SOURCE_WIDTH;
  const sy =
    layout === 'stats'
      ? (viewport.y + 0.10 * viewport.h) * SOURCE_HEIGHT
      : (viewport.y + 0.15 * viewport.h) * SOURCE_HEIGHT;
  const sw =
    layout === 'stats'
      ? 0.34 * viewport.w * SOURCE_WIDTH
      : 0.28 * viewport.w * SOURCE_WIDTH;
  const sh = 0.28 * viewport.h * SOURCE_HEIGHT;

  diffCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, diffCanvas.width, diffCanvas.height);
  return diffCtx.getImageData(0, 0, diffCanvas.width, diffCanvas.height).data;
}

export function signatureDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let total = 0;
  for (let i = 0; i < a.length; i += 4) {
    total += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  }
  return total / ((a.length / 4) * 3);
}
