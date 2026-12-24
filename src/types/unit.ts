export type StatKey = 'str' | 'mag' | 'spd' | 'dex' | 'def' | 'res' | 'lck' | 'cha';

export type RoiKey =
  | 'name'
  | 'lv'
  | 'hp'
  | 'class'
  | 'rating'
  | StatKey;

export type ImportMode = 'view-status' | 'unit-list';

export type SingleUnitLayout = 'view-status' | 'stats';

export type SingleUnitLayoutMode = 'auto' | SingleUnitLayout;

export type UnitSource =
  | 'view-status'
  | 'stats'
  | 'unit-list-status'
  | 'unit-list-stats'
  | 'manual';

export type UnitCompleteness = 'complete' | 'missing-stats' | 'missing-status';

export interface RoiDef {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'text' | 'num';
  color: string;
  label: string;
}

export interface ViewportRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CalibrationSettings {
  offsetX: number;
  offsetY: number;
  threshold: number;
}

export type UnitStats = Record<StatKey, number>;

export type BoostedStatMap = Partial<Record<StatKey | 'rating', boolean>>;

export interface SavedUnit {
  name: string;
  class?: string;
  lv?: number;
  hp?: number;
  rating?: number;
  ratingVerified: boolean;
  stats?: UnitStats;
  boostedStats?: BoostedStatMap;
  hasStatus?: boolean;
  hasBasicStats?: boolean;
  statusUpdatedAt?: string;
  statsUpdatedAt?: string;
  sources?: UnitSource[];
  updatedAt: string;
}

export interface UnitStatusPatch {
  name: string;
  class: string;
  lv: number;
  hp: number;
  source?: UnitSource;
}

export interface UnitBasicStatsPatch {
  name: string;
  rating: number;
  stats: UnitStats;
  ratingVerified: boolean;
  boostedStats?: BoostedStatMap;
  source?: UnitSource;
}

export interface MergeUnitResult {
  roster: RosterCache;
  unit: SavedUnit;
  canonicalName: string;
  entryKey: string;
  action: 'created' | 'merged' | 'updated' | 'duplicate';
}

export type RosterCache = Record<string, SavedUnit>;

export interface UnitFormState {
  name: string;
  class: string;
  lv: string;
  hp: string;
  rating: string;
  str: string;
  mag: string;
  spd: string;
  dex: string;
  def: string;
  res: string;
  lck: string;
  cha: string;
}

export type ToastTone = 'info' | 'success' | 'warn' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export type DigitTemplateBank = Record<string, string>;

export interface OcrBadgeState {
  label: string;
  tone: 'idle' | 'working' | 'matching' | 'verified' | 'warn' | 'error';
}
