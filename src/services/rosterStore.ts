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
export const ALLOW_DUPLICATES_STORAGE_KEY = 'fe_fortunes_weave_allow_duplicates_v1';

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

export function loadAllowDuplicates(): boolean {
  try {
    return localStorage.getItem(ALLOW_DUPLICATES_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAllowDuplicates(allow: boolean): void {
  localStorage.setItem(ALLOW_DUPLICATES_STORAGE_KEY, allow ? 'true' : 'false');
}

export function findUnitKeyCaseInsensitive(roster: RosterCache, name: string): string | null {
  const target = name.trim().toLowerCase();
  if (!target) return null;
  for (const [key, unit] of Object.entries(roster)) {
    if (key.toLowerCase() === target || unit.name.toLowerCase() === target) {
      return key;
    }
  }
  return null;
}

export function findUnitEntriesByName(
  roster: RosterCache,
  name: string,
): Array<[string, SavedUnit]> {
  const target = name.trim().toLowerCase();
  if (!target) return [];
  return Object.entries(roster).filter(([, unit]) => unit.name.toLowerCase() === target);
}

export function getUniqueCachedNames(roster: RosterCache): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const unit of Object.values(roster)) {
    const key = unit.name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      names.push(unit.name);
    }
  }
  return names;
}

function generateNextEntryKey(roster: RosterCache, baseName: string): string {
  const trimmed = baseName.trim();
  if (!roster[trimmed]) return trimmed;
  let n = 2;
  while (roster[`${trimmed} #${n}`]) {
    n++;
  }
  return `${trimmed} #${n}`;
}

function sameBoostedStats(a?: BoostedStatMap, b?: BoostedStatMap): boolean {
  const na = normalizeBoostedStats(a);
  const nb = normalizeBoostedStats(b);
  if (!na && !nb) return true;
  if (!na || !nb) return false;
  for (const k of [...STAT_KEYS, 'rating'] as const) {
    if (Boolean(na[k]) !== Boolean(nb[k])) return false;
  }
  return true;
}

export function isSameStatus(
  unit: SavedUnit,
  patch: Pick<UnitStatusPatch, 'class' | 'lv' | 'hp'>,
): boolean {
  if (!hasUnitStatus(unit)) return false;
  const existingClass = (unit.class || 'Unknown').trim().toLowerCase();
  const incomingClass = (patch.class || 'Unknown').trim().toLowerCase();
  return existingClass === incomingClass && unit.lv === patch.lv && unit.hp === patch.hp;
}

export function isSameBasicStats(
  unit: SavedUnit,
  patch: Pick<UnitBasicStatsPatch, 'rating' | 'stats' | 'boostedStats'>,
): boolean {
  if (!hasUnitBasicStats(unit) || !unit.stats) return false;
  if (unit.rating !== patch.rating) return false;
  for (const k of STAT_KEYS) {
    if (unit.stats[k] !== patch.stats[k]) return false;
  }
  return sameBoostedStats(unit.boostedStats, patch.boostedStats);
}

export function isExactSameUnit(a: SavedUnit, b: SavedUnit): boolean {
  const aStatus = hasUnitStatus(a);
  const bStatus = hasUnitStatus(b);
  const aStats = hasUnitBasicStats(a);
  const bStats = hasUnitBasicStats(b);
  if (aStatus !== bStatus || aStats !== bStats) return false;

  if (aStatus) {
    const statusEqual = isSameStatus(a, {
      class: b.class || 'Unknown',
      lv: b.lv ?? 1,
      hp: b.hp ?? 0,
    });
    if (!statusEqual) return false;
  }

  if (aStats && b.stats) {
    const statsEqual = isSameBasicStats(a, {
      rating: b.rating ?? 0,
      stats: b.stats,
      boostedStats: b.boostedStats,
    });
    if (!statsEqual) return false;
  }

  return true;
}

function pickMostRecentEntry(entries: Array<[string, SavedUnit]>): [string, SavedUnit] {
  return [...entries].sort(([, a], [, b]) =>
    (b.updatedAt || '').localeCompare(a.updatedAt || ''),
  )[0];
}

function appendSource(existing: UnitSource[] | undefined, next: UnitSource | undefined): UnitSource[] | undefined {
  if (!next) return existing;
  const set = new Set<UnitSource>(existing || []);
  set.add(next);
  return Array.from(set);
}

export interface MergeOptions {
  allowDuplicates?: boolean;
  targetKey?: string | null;
}

/**
 * Merges a Status section (class, lv, hp) into the roster without
 * clobbering existing Basic Stats or Rating.
 * When allowDuplicates is true:
 * - Completes any existing partial entry missing Status first
 * - Skips if an identical Status entry already exists
 * - Otherwise creates a new duplicate entry (e.g. "Cai #2")
 */
export function mergeUnitStatus(
  roster: RosterCache,
  patch: UnitStatusPatch,
  options: MergeOptions = {},
): MergeUnitResult {
  const now = new Date().toISOString();
  const entries = findUnitEntriesByName(roster, patch.name);
  const canonicalName = entries[0]?.[1].name || patch.name.trim();
  const allowDuplicates = Boolean(options.allowDuplicates);

  let targetKey: string | null = null;
  let existing: SavedUnit | undefined;

  if (allowDuplicates) {
    const missingStatusEntry = entries.find(([, u]) => !hasUnitStatus(u));
    if (missingStatusEntry) {
      [targetKey, existing] = missingStatusEntry;
    } else {
      const exactMatch = entries.find(([, u]) => isSameStatus(u, patch));
      if (exactMatch) {
        return {
          roster,
          unit: exactMatch[1],
          canonicalName,
          entryKey: exactMatch[0],
          action: 'duplicate',
        };
      }
      targetKey = generateNextEntryKey(roster, canonicalName);
    }
  } else if (entries.length > 0) {
    const missingStatusEntry = entries.find(([, u]) => !hasUnitStatus(u));
    [targetKey, existing] = missingStatusEntry ?? pickMostRecentEntry(entries);
  } else {
    targetKey = canonicalName;
  }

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
    [targetKey]: mergedUnit,
  };

  return {
    roster: nextRoster,
    unit: mergedUnit,
    canonicalName,
    entryKey: targetKey,
    action: !existing ? 'created' : hadStatus ? 'updated' : 'merged',
  };
}

/**
 * Merges a Basic Stats section (str..cha, rating, checksum) into the roster without
 * clobbering existing Status fields (class, lv, hp).
 * When allowDuplicates is true:
 * - Completes any existing partial entry missing Basic Stats first
 * - Skips if an identical Basic Stats entry already exists
 * - Otherwise creates a new duplicate entry (e.g. "Cai #2")
 */
export function mergeUnitBasicStats(
  roster: RosterCache,
  patch: UnitBasicStatsPatch,
  options: MergeOptions = {},
): MergeUnitResult {
  const now = new Date().toISOString();
  const entries = findUnitEntriesByName(roster, patch.name);
  const canonicalName = entries[0]?.[1].name || patch.name.trim();
  const allowDuplicates = Boolean(options.allowDuplicates);

  let targetKey: string | null = null;
  let existing: SavedUnit | undefined;

  if (allowDuplicates) {
    const missingStatsEntry = entries.find(([, u]) => !hasUnitBasicStats(u));
    if (missingStatsEntry) {
      [targetKey, existing] = missingStatsEntry;
    } else {
      const exactMatch = entries.find(([, u]) => isSameBasicStats(u, patch));
      if (exactMatch) {
        return {
          roster,
          unit: exactMatch[1],
          canonicalName,
          entryKey: exactMatch[0],
          action: 'duplicate',
        };
      }
      targetKey = generateNextEntryKey(roster, canonicalName);
    }
  } else if (entries.length > 0) {
    const missingStatsEntry = entries.find(([, u]) => !hasUnitBasicStats(u));
    [targetKey, existing] = missingStatsEntry ?? pickMostRecentEntry(entries);
  } else {
    targetKey = canonicalName;
  }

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
    [targetKey]: mergedUnit,
  };

  return {
    roster: nextRoster,
    unit: mergedUnit,
    canonicalName,
    entryKey: targetKey,
    action: !existing ? 'created' : hadStats ? 'updated' : 'merged',
  };
}

/**
 * Saves a complete unit (from View Status / Merge Causality / Manual Editor).
 * - If targetKey matches the edited unit's name, updates that specific entry in place.
 * - If allowDuplicates is true, skips exact duplicates and creates a new entry when any value differs.
 * - Otherwise overwrites the existing entry for that character.
 */
export function mergeUnitFull(
  roster: RosterCache,
  incoming: SavedUnit,
  options: MergeOptions = {},
): MergeUnitResult {
  const now = new Date().toISOString();
  const normalizedIncoming: SavedUnit = {
    ...incoming,
    name: incoming.name.trim(),
    class: incoming.class || 'Unknown',
    boostedStats: normalizeBoostedStats(incoming.boostedStats),
    hasStatus: hasUnitStatus(incoming),
    hasBasicStats: hasUnitBasicStats(incoming),
  };

  const entries = findUnitEntriesByName(roster, normalizedIncoming.name);
  const canonicalName = entries[0]?.[1].name || normalizedIncoming.name;
  const allowDuplicates = Boolean(options.allowDuplicates);

  // If user is explicitly editing a specific roster entry and kept the same character name, update in place
  const explicitKey = options.targetKey;
  if (
    explicitKey &&
    roster[explicitKey] &&
    roster[explicitKey].name.toLowerCase() === normalizedIncoming.name.toLowerCase()
  ) {
    const existing = roster[explicitKey];
    const updatedUnit: SavedUnit = {
      ...existing,
      ...normalizedIncoming,
      name: canonicalName,
      statusUpdatedAt: now,
      statsUpdatedAt: now,
      sources: appendSource(existing.sources, incoming.sources?.[0] ?? 'manual'),
      updatedAt: now,
    };
    return {
      roster: { ...roster, [explicitKey]: updatedUnit },
      unit: updatedUnit,
      canonicalName,
      entryKey: explicitKey,
      action: 'updated',
    };
  }

  let targetKey: string;
  let existing: SavedUnit | undefined;

  if (allowDuplicates) {
    const exactMatch = entries.find(([, u]) => isExactSameUnit(u, normalizedIncoming));
    if (exactMatch) {
      return {
        roster,
        unit: exactMatch[1],
        canonicalName,
        entryKey: exactMatch[0],
        action: 'duplicate',
      };
    }
    targetKey = generateNextEntryKey(roster, canonicalName);
  } else if (entries.length > 0) {
    [targetKey, existing] = pickMostRecentEntry(entries);
  } else {
    targetKey = canonicalName;
  }

  const mergedUnit: SavedUnit = {
    ...(existing || {}),
    ...normalizedIncoming,
    name: canonicalName,
    statusUpdatedAt: now,
    statsUpdatedAt: now,
    sources: appendSource(existing?.sources, incoming.sources?.[0] ?? 'view-status'),
    updatedAt: now,
  };

  const nextRoster: RosterCache = {
    ...roster,
    [targetKey]: mergedUnit,
  };

  return {
    roster: nextRoster,
    unit: mergedUnit,
    canonicalName,
    entryKey: targetKey,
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
