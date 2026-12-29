import type {
  CalibrationSettings,
  RoiDef,
  RoiKey,
  SingleUnitLayout,
  StatKey,
  ViewportRect,
} from '../types/unit';

export const SOURCE_WIDTH = 1920;
export const SOURCE_HEIGHT = 1080;

export const STORAGE_KEY = 'fe_fortunes_weave_roster_v1';
export const VP_STORAGE_KEY = 'fe_fortunes_weave_viewport_v1';

export const FULL_VIEWPORT: ViewportRect = { x: 0, y: 0, w: 1, h: 1 };

export const DEFAULT_CALIBRATION: CalibrationSettings = {
  offsetX: 0,
  offsetY: 0,
  threshold: 148,
};

export const STAT_KEYS: readonly StatKey[] = [
  'str',
  'mag',
  'spd',
  'dex',
  'def',
  'res',
  'lck',
  'cha',
] as const;

export const LEFT_STAT_KEYS: readonly StatKey[] = ['str', 'mag', 'spd', 'dex'] as const;
export const RIGHT_STAT_KEYS: readonly StatKey[] = ['def', 'res', 'lck', 'cha'] as const;

export const STAT_LABELS: Record<StatKey, string> = {
  str: 'Str',
  mag: 'Mag',
  spd: 'Spd',
  dex: 'Dex',
  def: 'Def',
  res: 'Res',
  lck: 'Lck',
  cha: 'Cha',
};

/**
 * Calibrated normalized ROIs (0.0 to 1.0 relative to 16:9 frame).
 * Measured directly against the Fire Emblem: Fortune's Weave View Status & Merge Causality UI.
 */
export const BASE_ROIS: Record<RoiKey, RoiDef> = {
  name:   { x: 0.079, y: 0.167, w: 0.145, h: 0.042, kind: 'text', color: '#38bdf8', label: 'Name' },
  lv:     { x: 0.109, y: 0.218, w: 0.042, h: 0.040, kind: 'num',  color: '#facc15', label: 'Lv' },
  hp:     { x: 0.109, y: 0.265, w: 0.042, h: 0.040, kind: 'num',  color: '#4ade80', label: 'HP' },
  // Class text sits between the left class sprite icon (~0.109) and right movement/weapon icon (~0.226)
  class:  { x: 0.112, y: 0.398, w: 0.115, h: 0.036, kind: 'text', color: '#c084fc', label: 'Class' },

  // Center-Left Basic Stats (x=0.394 clears trailing "g" on the "Mag" label)
  str:    { x: 0.394, y: 0.218, w: 0.039, h: 0.040, kind: 'num',  color: '#f87171', label: 'Str' },
  mag:    { x: 0.394, y: 0.265, w: 0.039, h: 0.040, kind: 'num',  color: '#e879f9', label: 'Mag' },
  spd:    { x: 0.394, y: 0.312, w: 0.039, h: 0.040, kind: 'num',  color: '#34d399', label: 'Spd' },
  dex:    { x: 0.394, y: 0.359, w: 0.039, h: 0.040, kind: 'num',  color: '#fb923c', label: 'Dex' },

  // Center-Right Rating & Basic Stats (x=0.527 clears trailing "g" on the "Rating" label)
  rating: { x: 0.527, y: 0.167, w: 0.052, h: 0.042, kind: 'num',  color: '#fbbf24', label: 'Rating' },
  def:    { x: 0.526, y: 0.218, w: 0.042, h: 0.040, kind: 'num',  color: '#94a3b8', label: 'Def' },
  res:    { x: 0.526, y: 0.265, w: 0.042, h: 0.040, kind: 'num',  color: '#818cf8', label: 'Res' },
  lck:    { x: 0.526, y: 0.312, w: 0.042, h: 0.040, kind: 'num',  color: '#fde047', label: 'Lck' },
  cha:    { x: 0.526, y: 0.359, w: 0.042, h: 0.040, kind: 'num',  color: '#f472b6', label: 'Cha' },
};

/**
 * Calibrated normalized ROIs (0.0 to 1.0 relative to 16:9 frame) for the full-screen Stats UI.
 * Verified against 1920x1080 Fortune's Weave Stats screenshots (with boosted yellow ▲ stats).
 */
export const STATS_SCREEN_ROIS: Record<RoiKey, RoiDef> = {
  // Centered between L and R buttons (bright white name; muted epithet stripped by high contrast delta)
  name:   { x: 0.340, y: 0.102, w: 0.320, h: 0.030, kind: 'text', color: '#38bdf8', label: 'Name' },
  // Upper-left unit status card
  class:  { x: 0.128, y: 0.190, w: 0.100, h: 0.028, kind: 'text', color: '#c084fc', label: 'Class' },
  hp:     { x: 0.159, y: 0.235, w: 0.028, h: 0.028, kind: 'num',  color: '#4ade80', label: 'HP' },
  lv:     { x: 0.158, y: 0.277, w: 0.028, h: 0.028, kind: 'num',  color: '#facc15', label: 'Lv' },

  // Bottom-left Basic Stats card (Left column)
  str:    { x: 0.144, y: 0.704, w: 0.036, h: 0.032, kind: 'num',  color: '#f87171', label: 'Str' },
  mag:    { x: 0.144, y: 0.748, w: 0.036, h: 0.032, kind: 'num',  color: '#e879f9', label: 'Mag' },
  spd:    { x: 0.144, y: 0.793, w: 0.036, h: 0.032, kind: 'num',  color: '#34d399', label: 'Spd' },
  dex:    { x: 0.144, y: 0.837, w: 0.036, h: 0.032, kind: 'num',  color: '#fb923c', label: 'Dex' },

  // Bottom-left Rating & Basic Stats card (Right column)
  rating: { x: 0.300, y: 0.658, w: 0.044, h: 0.030, kind: 'num',  color: '#fbbf24', label: 'Rating' },
  def:    { x: 0.228, y: 0.704, w: 0.036, h: 0.032, kind: 'num',  color: '#94a3b8', label: 'Def' },
  res:    { x: 0.228, y: 0.748, w: 0.036, h: 0.032, kind: 'num',  color: '#818cf8', label: 'Res' },
  lck:    { x: 0.228, y: 0.793, w: 0.036, h: 0.032, kind: 'num',  color: '#fde047', label: 'Lck' },
  cha:    { x: 0.228, y: 0.837, w: 0.036, h: 0.032, kind: 'num',  color: '#f472b6', label: 'Cha' },
};

export function getSingleUnitRois(layout: SingleUnitLayout): Record<RoiKey, RoiDef> {
  return layout === 'stats' ? STATS_SCREEN_ROIS : BASE_ROIS;
}
