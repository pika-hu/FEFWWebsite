import { STAT_KEYS } from '../data/rois';
import {
  buildRosterRows,
  type ComputedRosterRow,
  type RosterSourceEntry,
} from './rosterMetrics';
import type { SaveSlot } from '../types/saveSlot';
import type { RosterCache } from '../types/unit';

const CSV_HEADERS = [
  'Index',
  'Roster',
  'Unit',
  'Level',
  'Class',
  'Total/Lvl',
  'Total',
  'Offense Phys',
  'Offense Mag',
  'Defense',
  'HP',
  'Str',
  'Mag',
  'Spd',
  'Dex',
  'Def',
  'Res',
  'Lck',
  'Cha',
] as const;

function escapeCsvText(value: string): string {
  // Neutralize leading spreadsheet formula triggers on user-entered text fields
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatCsvNumber(value: number | null, maxDecimals = 2): string {
  if (value === null || Number.isNaN(value)) return '';
  if (Number.isInteger(value)) return String(value);
  return Number(value.toFixed(maxDecimals)).toString();
}

function sanitizeFilenameSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/**
 * Converts ComputedRosterRow entries into an RFC 4180 CSV matching the
 * View Roster table layout (with UTF-8 BOM for clean Excel / Google Sheets import).
 */
export function rosterRowsToCsv(rows: ComputedRosterRow[]): string {
  const lines: string[] = [CSV_HEADERS.join(',')];

  for (const row of rows) {
    const statCells = [
      formatCsvNumber(row.stats.hp, 0),
      ...STAT_KEYS.map((key) => formatCsvNumber(row.stats[key], 0)),
    ];

    const fields: string[] = [
      String(row.index),
      escapeCsvText(row.rosterLabel),
      escapeCsvText(row.unitName),
      formatCsvNumber(row.level, 0),
      escapeCsvText(row.className),
      formatCsvNumber(row.totalPerLvl, 4),
      formatCsvNumber(row.total, 0),
      formatCsvNumber(row.offensePhys, 2),
      formatCsvNumber(row.offenseMag, 2),
      formatCsvNumber(row.defense, 2),
      ...statCells,
    ];

    lines.push(fields.join(','));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadRosterCsv(roster: RosterCache): void {
  const source: RosterSourceEntry = {
    sourceId: 'cache',
    label: 'Cached Roster',
    shortLabel: 'Cached',
    colorIndex: 0,
    roster,
  };
  const rows = buildRosterRows([source], false);
  const datePart = new Date().toISOString().slice(0, 10);
  downloadCsvFile(rosterRowsToCsv(rows), `fortunes_weave_roster_${datePart}.csv`);
}

export function downloadSlotCsv(slot: SaveSlot): void {
  const source: RosterSourceEntry = {
    sourceId: `slot-${slot.slotId}`,
    label: slot.name,
    shortLabel: `#${slot.slotId} ${slot.name}`,
    colorIndex: 1,
    roster: slot.roster,
  };
  const rows = buildRosterRows([source], false);
  const safeSlug = sanitizeFilenameSlug(slot.name);
  downloadCsvFile(
    rosterRowsToCsv(rows),
    `fortunes_weave_slot${slot.slotId}_${safeSlug || 'roster'}.csv`,
  );
}

export function downloadViewerCsv(
  rows: ComputedRosterRow[],
  options: {
    normalized: boolean;
    sourceCount: number;
    singleSourceLabel?: string;
  },
): void {
  const datePart = new Date().toISOString().slice(0, 10);
  const modeTag = options.normalized ? 'normalized' : 'raw';
  const baseSlug =
    options.sourceCount === 1 && options.singleSourceLabel
      ? sanitizeFilenameSlug(options.singleSourceLabel) || 'roster'
      : `rosters_${options.sourceCount}`;
  const filename = `fortunes_weave_${baseSlug}_${modeTag}_${datePart}.csv`;
  downloadCsvFile(rosterRowsToCsv(rows), filename);
}
