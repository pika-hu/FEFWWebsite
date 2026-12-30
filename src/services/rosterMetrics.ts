import {
  getClassStatModifiers,
  type ClassStatModifiers,
  type FullStatKey,
} from '../data/classStatModifiers';
import { STAT_KEYS } from '../data/rois';
import { hasUnitBasicStats, hasUnitStatus } from './rosterStore';
import type { RosterSourceId } from '../types/saveSlot';
import type { BoostedStatMap, RosterCache, SavedUnit, StatKey } from '../types/unit';

export type ViewerSortColumn =
  | 'index'
  | 'roster'
  | 'unit'
  | 'level'
  | 'class'
  | 'totalPerLvl'
  | 'total'
  | 'offensePhys'
  | 'offenseMag'
  | 'defense'
  | 'hp'
  | StatKey;

export type SortDirection = 'asc' | 'desc';

export interface RosterSourceEntry {
  sourceId: RosterSourceId;
  label: string;
  shortLabel: string;
  colorIndex: number;
  roster: RosterCache;
}

export interface ComputedRosterRow {
  /** Unique row ID across loaded rosters: `${sourceId}::${entryKey}` */
  rowId: string;
  sourceId: RosterSourceId;
  rosterOrder: number;
  rosterLabel: string;
  rosterShortLabel: string;
  rosterColorIndex: number;
  /** Fixed 1-based original entry index within its source roster */
  index: number;
  entryKey: string;
  unitName: string;
  dupTag: string | null;
  level: number | null;
  className: string;
  hasStatus: boolean;
  hasBasicStats: boolean;
  unknownClass: boolean;
  modifiersApplied: ClassStatModifiers;
  boostedStats?: BoostedStatMap;
  rawStats: Record<FullStatKey, number | null>;
  stats: Record<FullStatKey, number | null>;
  total: number | null;
  totalPerLvl: number | null;
  offensePhys: number | null;
  offenseMag: number | null;
  defense: number | null;
}

export function buildRosterRows(
  sources: RosterSourceEntry[],
  normalized: boolean,
): ComputedRosterRow[] {
  const rows: ComputedRosterRow[] = [];

  sources.forEach((source, rosterOrder) => {
    const entries = Object.entries(source.roster);
    const nameCounts = new Map<string, number>();
    for (const [, unit] of entries) {
      const lower = unit.name.toLowerCase();
      nameCounts.set(lower, (nameCounts.get(lower) ?? 0) + 1);
    }

    entries.forEach(([entryKey, unit], idx) => {
      rows.push(
        computeSingleRow(
          source,
          rosterOrder,
          idx + 1,
          entryKey,
          unit,
          (nameCounts.get(unit.name.toLowerCase()) ?? 0) > 1,
          normalized,
        ),
      );
    });
  });

  return rows;
}

function computeSingleRow(
  source: RosterSourceEntry,
  rosterOrder: number,
  index: number,
  entryKey: string,
  unit: SavedUnit,
  hasDuplicates: boolean,
  normalized: boolean,
): ComputedRosterRow {
  const statusPresent = hasUnitStatus(unit);
  const statsPresent = hasUnitBasicStats(unit) && Boolean(unit.stats);
  const className = statusPresent ? unit.class?.trim() || 'Unknown' : '';
  const level = statusPresent && typeof unit.lv === 'number' ? unit.lv : null;

  const { modifiers, matched } = getClassStatModifiers(className);
  const unknownClass = Boolean(normalized && className && !matched);

  const rawHp = statusPresent && typeof unit.hp === 'number' ? unit.hp : null;
  const rawStats: Record<FullStatKey, number | null> = {
    hp: rawHp,
    str: statsPresent ? unit.stats!.str : null,
    mag: statsPresent ? unit.stats!.mag : null,
    spd: statsPresent ? unit.stats!.spd : null,
    dex: statsPresent ? unit.stats!.dex : null,
    def: statsPresent ? unit.stats!.def : null,
    res: statsPresent ? unit.stats!.res : null,
    lck: statsPresent ? unit.stats!.lck : null,
    cha: statsPresent ? unit.stats!.cha : null,
  };

  const effectiveStats: Record<FullStatKey, number | null> = {
    hp: rawStats.hp !== null ? rawStats.hp - (normalized ? modifiers.hp : 0) : null,
    str: rawStats.str !== null ? rawStats.str - (normalized ? modifiers.str : 0) : null,
    mag: rawStats.mag !== null ? rawStats.mag - (normalized ? modifiers.mag : 0) : null,
    spd: rawStats.spd !== null ? rawStats.spd - (normalized ? modifiers.spd : 0) : null,
    dex: rawStats.dex !== null ? rawStats.dex - (normalized ? modifiers.dex : 0) : null,
    def: rawStats.def !== null ? rawStats.def - (normalized ? modifiers.def : 0) : null,
    res: rawStats.res !== null ? rawStats.res - (normalized ? modifiers.res : 0) : null,
    lck: rawStats.lck !== null ? rawStats.lck - (normalized ? modifiers.lck : 0) : null,
    cha: rawStats.cha !== null ? rawStats.cha - (normalized ? modifiers.cha : 0) : null,
  };

  // Formulas from "Normalized P3 Merged Start":
  // Total = SUM(HP..Cha)
  // Total/Lvl = Total / Level
  // Offense Phys = Str + Spd + 0.75 * Dex + 0.25 * Lck
  // Offense Mag = Mag + Spd + 0.5 * Dex + 0.5 * Lck
  // Defense = HP + Def + Res
  let total: number | null = null;
  if (effectiveStats.hp !== null && statsPresent) {
    let sum = effectiveStats.hp;
    for (const key of STAT_KEYS) {
      sum += effectiveStats[key] ?? 0;
    }
    total = sum;
  }

  const totalPerLvl =
    total !== null && level !== null && level > 0 ? total / level : null;

  const offensePhys =
    statsPresent &&
    effectiveStats.str !== null &&
    effectiveStats.spd !== null &&
    effectiveStats.dex !== null &&
    effectiveStats.lck !== null
      ? effectiveStats.str +
        effectiveStats.spd +
        0.75 * effectiveStats.dex +
        0.25 * effectiveStats.lck
      : null;

  const offenseMag =
    statsPresent &&
    effectiveStats.mag !== null &&
    effectiveStats.spd !== null &&
    effectiveStats.dex !== null &&
    effectiveStats.lck !== null
      ? effectiveStats.mag +
        effectiveStats.spd +
        0.5 * effectiveStats.dex +
        0.5 * effectiveStats.lck
      : null;

  const defense =
    effectiveStats.hp !== null &&
    effectiveStats.def !== null &&
    effectiveStats.res !== null
      ? effectiveStats.hp + effectiveStats.def + effectiveStats.res
      : null;

  const dupSuffixMatch = entryKey.match(/#\d+$/);
  const dupTag = hasDuplicates ? (dupSuffixMatch ? dupSuffixMatch[0] : '#1') : null;

  return {
    rowId: `${source.sourceId}::${entryKey}`,
    sourceId: source.sourceId,
    rosterOrder,
    rosterLabel: source.label,
    rosterShortLabel: source.shortLabel,
    rosterColorIndex: source.colorIndex,
    index,
    entryKey,
    unitName: unit.name,
    dupTag,
    level,
    className,
    hasStatus: statusPresent,
    hasBasicStats: statsPresent,
    unknownClass,
    modifiersApplied: modifiers,
    boostedStats: unit.boostedStats,
    rawStats,
    stats: effectiveStats,
    total,
    totalPerLvl,
    offensePhys,
    offenseMag,
    defense,
  };
}

export function getDefaultSortDirection(column: ViewerSortColumn): SortDirection {
  if (column === 'index' || column === 'roster' || column === 'unit' || column === 'class') {
    return 'asc';
  }
  return 'desc';
}

function getNumericSortValue(row: ComputedRosterRow, column: ViewerSortColumn): number | null {
  switch (column) {
    case 'index':
      return row.index;
    case 'level':
      return row.level;
    case 'totalPerLvl':
      return row.totalPerLvl;
    case 'total':
      return row.total;
    case 'offensePhys':
      return row.offensePhys;
    case 'offenseMag':
      return row.offenseMag;
    case 'defense':
      return row.defense;
    case 'hp':
    case 'str':
    case 'mag':
    case 'spd':
    case 'dex':
    case 'def':
    case 'res':
    case 'lck':
    case 'cha':
      return row.stats[column];
    default:
      return null;
  }
}

export function sortRosterRows(
  rows: ComputedRosterRow[],
  column: ViewerSortColumn,
  direction: SortDirection,
): ComputedRosterRow[] {
  const dir = direction === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    let cmp = 0;

    if (column === 'roster' || column === 'unit' || column === 'class') {
      const valA =
        column === 'roster' ? a.rosterLabel : column === 'unit' ? a.unitName : a.className;
      const valB =
        column === 'roster' ? b.rosterLabel : column === 'unit' ? b.unitName : b.className;

      const emptyA = !valA.trim();
      const emptyB = !valB.trim();
      if (emptyA && emptyB) {
        cmp = 0;
      } else if (emptyA) {
        return 1; // Always push empty values to the bottom
      } else if (emptyB) {
        return -1;
      } else {
        cmp = valA.localeCompare(valB, undefined, { sensitivity: 'base' }) * dir;
      }
    } else {
      const valA = getNumericSortValue(a, column);
      const valB = getNumericSortValue(b, column);
      if (valA === null && valB === null) {
        cmp = 0;
      } else if (valA === null) {
        return 1; // Always push missing stats to the bottom
      } else if (valB === null) {
        return -1;
      } else {
        cmp = (valA - valB) * dir;
      }
    }

    if (cmp !== 0) return cmp;

    // Stable tie-breakers: roster selection order -> original index -> entryKey
    if (a.rosterOrder !== b.rosterOrder) return a.rosterOrder - b.rosterOrder;
    if (a.index !== b.index) return a.index - b.index;
    return a.entryKey.localeCompare(b.entryKey, undefined, { numeric: true });
  });
}

export function formatDecimal(value: number | null, maxDecimals = 2, fixed = false): string {
  if (value === null || Number.isNaN(value)) return '—';
  if (fixed) return value.toFixed(maxDecimals);
  // Strip trailing zeros for clean sheet-like numbers (e.g. 93.25, 82.5, 99)
  return Number(value.toFixed(maxDecimals)).toString();
}
