import { BASE_ROIS, SOURCE_HEIGHT, SOURCE_WIDTH } from '../data/rois';
import type { CalibrationSettings, RoiDef, RoiKey, ViewportRect } from '../types/unit';

export interface DebugCropItem {
  key: RoiKey;
  label: string;
  color: string;
  dataUrl: string;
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

  for (const baseRoi of Object.values(BASE_ROIS)) {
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
): DebugCropItem[] {
  return (Object.entries(BASE_ROIS) as [RoiKey, RoiDef][]).map(([key, baseRoi]) => {
    const roi = getAdjustedRoi(baseRoi, viewport, calibration);
    const patch = buildPreprocessedPatch(sourceCanvas, roi, calibration.threshold);
    return {
      key,
      label: roi.label,
      color: roi.color,
      dataUrl: patch.toDataURL('image/png'),
    };
  });
}

export function computeFrameSignature(
  sourceCanvas: HTMLCanvasElement,
  diffCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
): Uint8ClampedArray {
  const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true });
  if (!diffCtx) return new Uint8ClampedArray();

  // Focus tightly on the Character Name & Portrait area so switching units on the same menu triggers a diff
  const sx = (viewport.x + 0.07 * viewport.w) * SOURCE_WIDTH;
  const sy = (viewport.y + 0.15 * viewport.h) * SOURCE_HEIGHT;
  const sw = 0.28 * viewport.w * SOURCE_WIDTH;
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
