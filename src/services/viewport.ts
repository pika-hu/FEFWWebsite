import { FULL_VIEWPORT, VP_STORAGE_KEY } from '../data/rois';
import type { ViewportRect } from '../types/unit';

export function loadSavedViewport(): ViewportRect {
  try {
    const raw = localStorage.getItem(VP_STORAGE_KEY);
    if (!raw) return FULL_VIEWPORT;
    const vp = JSON.parse(raw) as Partial<ViewportRect>;
    if (
      typeof vp.x === 'number' &&
      typeof vp.y === 'number' &&
      typeof vp.w === 'number' &&
      typeof vp.h === 'number' &&
      vp.w > 0.2 &&
      vp.h > 0.2
    ) {
      return { x: vp.x, y: vp.y, w: vp.w, h: vp.h };
    }
  } catch {
    // Ignore malformed localStorage value
  }
  return FULL_VIEWPORT;
}

export function persistViewport(vp: ViewportRect): void {
  localStorage.setItem(VP_STORAGE_KEY, JSON.stringify(vp));
}

export function formatViewportLabel(vp: ViewportRect): string {
  const isFull = vp.x < 0.005 && vp.y < 0.005 && vp.w > 0.99 && vp.h > 0.99;
  return isFull
    ? 'Full Frame (0,0 → 1,1)'
    : `Custom (${vp.x.toFixed(3)}, ${vp.y.toFixed(3)} → ${(vp.x + vp.w).toFixed(3)}, ${(vp.y + vp.h).toFixed(3)})`;
}

export function detectActiveViewport(canvas: HTMLCanvasElement, threshold = 15): ViewportRect {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = canvas;
  if (!ctx || w === 0 || h === 0) return FULL_VIEWPORT;

  const data = ctx.getImageData(0, 0, w, h).data;

  const isRowActive = (y: number) => {
    let sum = 0;
    let count = 0;
    const step = Math.max(1, Math.floor(w / 120));
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
      count++;
    }
    return sum / count > threshold;
  };

  const isColActive = (x: number, yStart: number, yEnd: number) => {
    let sum = 0;
    let count = 0;
    const step = Math.max(1, Math.floor((yEnd - yStart) / 90));
    for (let y = yStart; y < yEnd; y += step) {
      const i = (y * w + x) * 4;
      sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
      count++;
    }
    return sum / count > threshold;
  };

  let top = 0;
  let bottom = h - 1;
  let left = 0;
  let right = w - 1;

  while (top < h / 2 && !isRowActive(top)) top++;
  while (bottom > h / 2 && !isRowActive(bottom)) bottom--;
  while (left < w / 2 && !isColActive(left, top, bottom)) left++;
  while (right > w / 2 && !isColActive(right, top, bottom)) right--;

  return {
    x: left / w,
    y: top / h,
    w: Math.max(0.2, (right - left) / w),
    h: Math.max(0.2, (bottom - top) / h),
  };
}
