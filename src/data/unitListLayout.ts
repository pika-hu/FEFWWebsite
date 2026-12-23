import type { StatKey } from '../types/unit';

export type UnitListTab = 'status' | 'basic';
export type DetectedUnitListTab = UnitListTab | 'skills' | 'combat' | 'unknown';

export interface UnitListColumnDef {
  key: string;
  label: string;
  x: number;
  w: number;
  kind: 'text' | 'num';
  color: string;
}

/**
 * Pixel-verified 16:9 normalized grid geometry for Fire Emblem: Fortune's Weave Unit List.
 * Measured directly against 1920x1080 Status & Basic Stats screenshots:
 * - 11 rows per page
 * - Row pitch: 66px (0.061111)
 * - Row inner box height: 58px (0.053704)
 */
export const UNIT_LIST_ROW_COUNT = 11;
export const UNIT_LIST_ROW_START_Y = 0.206;
export const UNIT_LIST_ROW_PITCH_Y = 0.061111;
export const UNIT_LIST_ROW_HEIGHT = 0.0537;

// Vertical crop band inside each row: cleanly captures 20px text while staying above the Lv EXP bar
export const UNIT_LIST_TEXT_OFFSET_Y = 0.011;
export const UNIT_LIST_TEXT_HEIGHT = 0.032;

// Full table horizontal span for grid rendering
export const UNIT_LIST_TABLE_LEFT = 0.047;
export const UNIT_LIST_TABLE_RIGHT = 0.952;

// Opaque portrait region inside each row (invariant to cursor highlight bar)
export const UNIT_LIST_PORTRAIT_X = 0.064;
export const UNIT_LIST_PORTRAIT_W = 0.044;
export const UNIT_LIST_PORTRAIT_OFFSET_Y = 0.005;
export const UNIT_LIST_PORTRAIT_H = 0.044;

// Top tab-pill border sampling coordinates (no text inside border lines -> zero bias)
export const UNIT_LIST_TAB_PILLS: Record<
  Exclude<DetectedUnitListTab, 'unknown'>,
  { x1: number; x2: number; label: string }
> = {
  status: { x1: 0.275, x2: 0.375, label: 'Status' },
  skills: { x1: 0.395, x2: 0.490, label: 'Skills' },
  combat: { x1: 0.505, x2: 0.610, label: 'Combat Stats' },
  basic:  { x1: 0.625, x2: 0.730, label: 'Basic Stats' },
};

export const UNIT_LIST_TAB_BORDER_YS = [0.104, 0.105, 0.133, 0.134] as const;

// Shared Units Name column (clear of left portrait edge; adaptive delta ignores faint right crest)
export const UNIT_LIST_NAME_COL: UnitListColumnDef = {
  key: 'name',
  label: 'Name',
  x: 0.120,
  w: 0.100,
  kind: 'text',
  color: '#38bdf8',
};

// Status tab columns (Class past left sprite, Max HP right of '/', Lv left of 'Next:' & above EXP bar)
export const UNIT_LIST_STATUS_COLS: readonly UnitListColumnDef[] = [
  UNIT_LIST_NAME_COL,
  { key: 'class', label: 'Class', x: 0.268, w: 0.140, kind: 'text', color: '#c084fc' },
  { key: 'hp',    label: 'HP',    x: 0.450, w: 0.028, kind: 'num',  color: '#4ade80' },
  { key: 'lv',    label: 'Lv',    x: 0.571, w: 0.031, kind: 'num',  color: '#facc15' },
] as const;

export const UNIT_LIST_STAT_COL_COLORS: Record<StatKey | 'rating', string> = {
  str: '#f87171',
  mag: '#e879f9',
  spd: '#34d399',
  dex: '#fb923c',
  def: '#94a3b8',
  res: '#818cf8',
  lck: '#fde047',
  cha: '#f472b6',
  rating: '#fbbf24',
};

// Basic Stats tab columns (Str..Cha + Rating)
export const UNIT_LIST_BASIC_COLS: readonly UnitListColumnDef[] = [
  UNIT_LIST_NAME_COL,
  { key: 'str',    label: 'Str',    x: 0.238, w: 0.069, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.str },
  { key: 'mag',    label: 'Mag',    x: 0.314, w: 0.070, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.mag },
  { key: 'spd',    label: 'Spd',    x: 0.391, w: 0.070, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.spd },
  { key: 'dex',    label: 'Dex',    x: 0.468, w: 0.070, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.dex },
  { key: 'def',    label: 'Def',    x: 0.545, w: 0.070, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.def },
  { key: 'res',    label: 'Res',    x: 0.622, w: 0.070, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.res },
  { key: 'lck',    label: 'Lck',    x: 0.699, w: 0.070, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.lck },
  { key: 'cha',    label: 'Cha',    x: 0.776, w: 0.070, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.cha },
  { key: 'rating', label: 'Rating', x: 0.854, w: 0.094, kind: 'num', color: UNIT_LIST_STAT_COL_COLORS.rating },
] as const;

export function getColumnsForTab(tab: UnitListTab): readonly UnitListColumnDef[] {
  return tab === 'status' ? UNIT_LIST_STATUS_COLS : UNIT_LIST_BASIC_COLS;
}
