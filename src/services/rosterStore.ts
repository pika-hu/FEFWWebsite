import { STAT_KEYS, STORAGE_KEY } from '../data/rois';
import type {
  BoostedStatMap,
  ImportMode,
  MergeUnitResult,
  RosterCache,
  SavedUnit,
  UnitBasicStatsPatch,
  UnitCompleteness,
  UnitFormState,
  UnitSource,
  UnitStats,
  UnitStatusPatch,
} from '../types/unit';

export const PROTAGONIST_STORAGE_KEY = 'fe_fortunes_weave_protagonist_v1';
export const IMPORT_MODE_STORAGE_KEY = 'fe_fortunes_weave_import_mode_v1';

export function hasUnitStatus(unit: SavedUnit): boolean {
  if (typeof unit.hasStatus === 'boolean') return unit.hasStatus;
  return Boolean(unit.class || unit.lv !== undefined || unit.hp !== undefined);
}

export function hasUnitBasicStats(unit: SavedUnit): boolean {
  if (typeof unit.hasBasicStats === 'boolean') return unit.hasBasicStats;
  return Boolean(unit.stats && unit.rating !== undefined);
}

export function getUnitCompleteness(unit: SavedUnit): UnitCompleteness {
  const status = hasUnitStatus(unit);
  const stats = hasUnitBasicStats(unit);
  if (status && stats) return 'complete';
  if (status && !stats) return 'missing-stats';
  return 'missing-status';
}

export function isUnitComplete(unit: SavedUnit): boolean {
  return getUnitCompleteness(unit) === 'complete';
}

export function normalizeBoostedStats(raw?: BoostedStatMap): BoostedStatMap | undefined {
  if (!raw) return undefined;
  const cleaned: BoostedStatMap = {};
  let anyStatBoosted = false;
  for (const k of STAT_KEYS) {
    if (raw[k]) {
      cleaned[k] = true;
      anyStatBoosted = true;
    }
  }
  if (anyStatBoosted || raw.rating) {
    cleaned.rating = true;
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export function normalizeSavedUnit(raw: SavedUnit): SavedUnit {
  const rest = { ...raw } as SavedUnit & { mov?: unknown };
  delete rest.mov;
  return {
    ...rest,
    boostedStats: normalizeBoostedStats(raw.boostedStats),
    hasStatus: hasUnitStatus(raw),
    hasBasicStats: hasUnitBasicStats(raw),
    ratingVerified: Boolean(raw.ratingVerified),
  };
}

export function readRosterCache(): RosterCache {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as RosterCache;
    const normalized: RosterCache = {};
    for (const [key, unit] of Object.entries(parsed)) {
      if (unit && typeof unit === 'object' && unit.name) {
        normalized[key] = normalizeSavedUnit(unit);
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

export function writeRosterCache(data: RosterCache): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function clearRosterCache(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function loadProtagonistName(): string {
  try {
    return localStorage.getItem(PROTAGONIST_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveProtagonistName(name: string): void {
  const trimmed = name.trim();
  if (!trimmed) {
    localStorage.removeItem(PROTAGONIST_STORAGE_KEY);
  } else {
    localStorage.setItem(PROTAGONIST_STORAGE_KEY, trimmed);
  }
}

export function loadImportMode(): ImportMode {
  try {
    const saved = localStorage.getItem(IMPORT_MODE_STORAGE_KEY);
    if (saved === 'unit-list' || saved === 'view-status') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'view-status';
}

export function saveImportMode(mode: ImportMode): void {
  localStorage.setItem(IMPORT_MODE_STORAGE_KEY, mode);
}

export function findUnitKeyCaseInsensitive(roster: RosterCache, name: string): string | null {
  const target = name.trim().toLowerCase();
  if (!target) return null;
  for (const key of Object.keys(roster)) {
    if (key.toLowerCase() === target) return key;
  }
  return null;
}

function appendSource(existing: UnitSource[] | undefined, next: UnitSource | undefined): UnitSource[] | undefined {
  if (!next) return existing;
  const set = new Set<UnitSource>(existing || []);
  set.add(next);
  return Array.from(set);
}

/**
 * Merges a Status section (class, lv, hp) into the roster without
 * clobbering existing Basic Stats or Rating.
 */
export function mergeUnitStatus(
  roster: RosterCache,
  patch: UnitStatusPatch,
): MergeUnitResult {
  const now = new Date().toISOString();
  const existingKey = findUnitKeyCaseInsensitive(roster, patch.name);
  const existing = existingKey ? roster[existingKey] : undefined;
  const canonicalName = existingKey || patch.name.trim();

  const hadStatus = existing ? hasUnitStatus(existing) : false;
  const mergedUnit: SavedUnit = {
    ...(existing || {
      name: canonicalName,
      ratingVerified: false,
      hasBasicStats: false,
    }),
    name: canonicalName,
    class: patch.class.trim() || existing?.class || 'Unknown',
    lv: patch.lv,
    hp: patch.hp,
    hasStatus: true,
    statusUpdatedAt: now,
    sources: appendSource(existing?.sources, patch.source ?? 'unit-list-status'),
    updatedAt: now,
  };

  const nextRoster: RosterCache = {
    ...roster,
    [canonicalName]: mergedUnit,
  };

  return {
    roster: nextRoster,
    unit: mergedUnit,
    canonicalName,
    action: !existing ? 'created' : hadStatus ? 'updated' : 'merged',
  };
}

/**
 * Merges a Basic Stats section (str..cha, rating, checksum) into the roster without
 * clobbering existing Status fields (class, lv, hp).
 */
export function mergeUnitBasicStats(
  roster: RosterCache,
  patch: UnitBasicStatsPatch,
): MergeUnitResult {
  const now = new Date().toISOString();
  const existingKey = findUnitKeyCaseInsensitive(roster, patch.name);
  const existing = existingKey ? roster[existingKey] : undefined;
  const canonicalName = existingKey || patch.name.trim();

  const hadStats = existing ? hasUnitBasicStats(existing) : false;
  const mergedUnit: SavedUnit = {
    ...(existing || {
      name: canonicalName,
      hasStatus: false,
    }),
    name: canonicalName,
    rating: patch.rating,
    ratingVerified: patch.ratingVerified,
    stats: { ...patch.stats },
    boostedStats: normalizeBoostedStats(patch.boostedStats),
    hasBasicStats: true,
    statsUpdatedAt: now,
    sources: appendSource(existing?.sources, patch.source ?? 'unit-list-stats'),
    updatedAt: now,
  };

  const nextRoster: RosterCache = {
    ...roster,
    [canonicalName]: mergedUnit,
  };

  return {
    roster: nextRoster,
    unit: mergedUnit,
    canonicalName,
    action: !existing ? 'created' : hadStats ? 'updated' : 'merged',
  };
}

/**
 * Saves a complete unit (from View Status / Merge Causality / Manual Editor),
 * overwriting any existing entry for that character.
 */
export function mergeUnitFull(
  roster: RosterCache,
  incoming: SavedUnit,
): MergeUnitResult {
  const existingKey = findUnitKeyCaseInsensitive(roster, incoming.name);
  const existing = existingKey ? roster[existingKey] : undefined;
  const canonicalName = existingKey || incoming.name.trim();
  const now = new Date().toISOString();

  const mergedUnit: SavedUnit = {
    ...(existing || {}),
    name: canonicalName,
    class: incoming.class || 'Unknown',
    lv: incoming.lv,
    hp: incoming.hp,
    rating: incoming.rating,
    ratingVerified: incoming.ratingVerified,
    stats: incoming.stats,
    boostedStats: normalizeBoostedStats(incoming.boostedStats),
    hasStatus: hasUnitStatus(incoming),
    hasBasicStats: hasUnitBasicStats(incoming),
    statusUpdatedAt: now,
    statsUpdatedAt: now,
    sources: appendSource(existing?.sources, incoming.sources?.[0] ?? 'view-status'),
    updatedAt: now,
  };

  const nextRoster: RosterCache = {
    ...roster,
    [canonicalName]: mergedUnit,
  };

  return {
    roster: nextRoster,
    unit: mergedUnit,
    canonicalName,
    action: existing ? 'updated' : 'created',
  };
}

export function createEmptyUnitForm(): UnitFormState {
  return {
    name: '',
    class: '',
    lv: '',
    hp: '',
    rating: '',
    str: '',
    mag: '',
    spd: '',
    dex: '',
    def: '',
    res: '',
    lck: '',
    cha: '',
  };
}

export function unitToFormState(unit: SavedUnit): UnitFormState {
  return {
    name: unit.name,
    class: unit.class ?? '',
    lv: unit.lv !== undefined ? String(unit.lv) : '',
    hp: unit.hp !== undefined ? String(unit.hp) : '',
    rating: unit.rating !== undefined ? String(unit.rating) : '',
    str: unit.stats ? String(unit.stats.str) : '',
    mag: unit.stats ? String(unit.stats.mag) : '',
    spd: unit.stats ? String(unit.stats.spd) : '',
    dex: unit.stats ? String(unit.stats.dex) : '',
    def: unit.stats ? String(unit.stats.def) : '',
    res: unit.stats ? String(unit.stats.res) : '',
    lck: unit.stats ? String(unit.stats.lck) : '',
    cha: unit.stats ? String(unit.stats.cha) : '',
  };
}

export function computeChecksum(form: UnitFormState): {
  sum: number;
  rating: number;
  isValid: boolean;
} {
  const rating = parseInt(form.rating, 10) || 0;
  const sum = STAT_KEYS.reduce((acc, k) => acc + (parseInt(form[k], 10) || 0), 0);
  return { sum, rating, isValid: rating > 0 && sum === rating };
}

export function formStateToSavedUnit(
  form: UnitFormState,
  source: UnitSource = 'view-status',
  boostedStats?: BoostedStatMap,
): SavedUnit {
  const now = new Date().toISOString();
  const name = form.name.trim();
  const unitClass = form.class.trim() || 'Unknown';
  const lv = parseInt(form.lv, 10) || 1;
  const hp = parseInt(form.hp, 10) || 0;
  const rating = parseInt(form.rating, 10) || 0;

  const stats = {} as UnitStats;
  for (const k of STAT_KEYS) {
    stats[k] = parseInt(form[k], 10) || 0;
  }

  const statSum = Object.values(stats).reduce((a, b) => a + b, 0);

  return {
    name,
    class: unitClass,
    lv,
    hp,
    rating,
    ratingVerified: rating > 0 && statSum === rating,
    stats,
    boostedStats: normalizeBoostedStats(boostedStats),
    hasStatus: true,
    hasBasicStats: true,
    statusUpdatedAt: now,
    statsUpdatedAt: now,
    sources: [source],
    updatedAt: now,
  };
}

export function downloadRosterJson(roster: RosterCache): void {
  const payload = {
    game: "Fire Emblem: Fortune's Weave",
    exportedAt: new Date().toISOString(),
    storageKey: STORAGE_KEY,
    units: roster,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fortunes_weave_roster_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function copyRosterJson(roster: RosterCache): Promise<boolean> {
  const jsonStr = JSON.stringify(roster, null, 2);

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
