import { useEffect, useMemo, useRef, useState } from 'react';
import { STAT_KEYS, STAT_LABELS } from '../data/rois';
import { downloadViewerCsv } from '../services/csvExport';
import {
  buildRosterRows,
  formatDecimal,
  getDefaultSortDirection,
  sortRosterRows,
  type ComputedRosterRow,
  type RosterSourceEntry,
  type SortDirection,
  type ViewerSortColumn,
} from '../services/rosterMetrics';
import { formatSlotTimestamp } from '../services/saveSlotStore';
import {
  MAX_SAVE_SLOTS,
  type RosterSourceId,
  type SaveSlot,
  type SaveSlotMap,
} from '../types/saveSlot';
import type { RosterCache, StatKey, ToastTone } from '../types/unit';

interface RosterViewerPageProps {
  isActive: boolean;
  roster: RosterCache;
  slots: SaveSlotMap;
  selectedSources: RosterSourceId[];
  onChangeSelectedSources: (next: RosterSourceId[]) => void;
  onNavigateToExtractor: () => void;
  onNavigateToSavedRosters: () => void;
  showToast: (message: string, tone?: ToastTone) => void;
}

const ROSTER_BADGE_STYLES = [
  'bg-amber-500/15 border-amber-400/45 text-amber-200',
  'bg-sky-500/15 border-sky-400/45 text-sky-200',
  'bg-emerald-500/15 border-emerald-400/45 text-emerald-200',
  'bg-violet-500/15 border-violet-400/45 text-violet-200',
  'bg-rose-500/15 border-rose-400/45 text-rose-200',
  'bg-cyan-500/15 border-cyan-400/45 text-cyan-200',
  'bg-orange-500/15 border-orange-400/45 text-orange-200',
  'bg-teal-500/15 border-teal-400/45 text-teal-200',
] as const;

const ROSTER_DOT_COLORS = [
  'bg-amber-400',
  'bg-sky-400',
  'bg-emerald-400',
  'bg-violet-400',
  'bg-rose-400',
  'bg-cyan-400',
  'bg-orange-400',
  'bg-teal-400',
] as const;

function getColorIndexForSource(sourceId: RosterSourceId): number {
  if (sourceId === 'cache') return 0;
  const num = parseInt(sourceId.replace('slot-', ''), 10);
  if (Number.isNaN(num)) return 1;
  // Reserve index 0 for Cached Roster, cycle 1..7 for save slots
  return ((num - 1) % (ROSTER_BADGE_STYLES.length - 1)) + 1;
}

function formatSignedModifier(mod: number): string {
  if (mod === 0) return '0';
  return mod > 0 ? `+${mod}` : String(mod);
}

function PinIcon({ pinned }: { pinned: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill={pinned ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.7}
      className="w-3.5 h-3.5"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12.5 3.5l4 4-2 2-1.5-.5-3 3 .5 3-1.5 1.5-3-3-3 3 3-3-3-3 1.5-1.5 3 .5 3-3-.5-1.5 2-2z"
      />
    </svg>
  );
}

export function RosterViewerPage({
  isActive,
  roster,
  slots,
  selectedSources,
  onChangeSelectedSources,
  onNavigateToExtractor,
  onNavigateToSavedRosters,
  showToast,
}: RosterViewerPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [normalized, setNormalized] = useState(false);
  const [sortColumn, setSortColumn] = useState<ViewerSortColumn>('index');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [pinnedRowIds, setPinnedRowIds] = useState<Set<string>>(() => new Set());
  const [pickerOpen, setPickerOpen] = useState(false);

  const pickerRef = useRef<HTMLDivElement | null>(null);

  const occupiedSlots = useMemo(() => {
    const list: SaveSlot[] = [];
    for (let id = 1; id <= MAX_SAVE_SLOTS; id++) {
      const slot = slots[id];
      if (slot) list.push(slot);
    }
    return list;
  }, [slots]);

  const cacheCount = Object.keys(roster).length;

  // Close multi-select dropdown when navigating away from View Roster
  useEffect(() => {
    if (!isActive) {
      setPickerOpen(false);
    }
  }, [isActive]);

  // Close multi-select roster dropdown on outside click or Escape
  useEffect(() => {
    if (!pickerOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  // Resolve selected source IDs to active RosterSourceEntry items
  const activeSourceEntries = useMemo<RosterSourceEntry[]>(() => {
    const entries: RosterSourceEntry[] = [];
    for (const sourceId of selectedSources) {
      if (sourceId === 'cache') {
        entries.push({
          sourceId: 'cache',
          label: 'Cached Roster',
          shortLabel: 'Cached',
          colorIndex: getColorIndexForSource('cache'),
          roster,
        });
      } else if (sourceId.startsWith('slot-')) {
        const slotId = parseInt(sourceId.slice(5), 10);
        const slot = slots[slotId];
        if (slot) {
          entries.push({
            sourceId,
            label: slot.name,
            shortLabel: `#${slot.slotId} ${slot.name}`,
            colorIndex: getColorIndexForSource(sourceId),
            roster: slot.roster,
          });
        }
      }
    }
    return entries;
  }, [selectedSources, roster, slots]);

  // Build rows with fixed per-roster original index & optional class normalization
  const allRows = useMemo(
    () => buildRosterRows(activeSourceEntries, normalized),
    [activeSourceEntries, normalized],
  );

  // Split into pinned (always visible regardless of search!) and unpinned (filtered by search)
  const { pinnedRows, unpinnedRows, unknownClassCount } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const pinned: ComputedRosterRow[] = [];
    const unpinned: ComputedRosterRow[] = [];
    let unknownCount = 0;

    for (const row of allRows) {
      if (row.unknownClass) unknownCount++;

      if (pinnedRowIds.has(row.rowId)) {
        pinned.push(row);
      } else {
        if (
          !q ||
          row.unitName.toLowerCase().includes(q) ||
          row.className.toLowerCase().includes(q) ||
          row.rosterLabel.toLowerCase().includes(q)
        ) {
          unpinned.push(row);
        }
      }
    }

    return {
      pinnedRows: sortRosterRows(pinned, sortColumn, sortDirection),
      unpinnedRows: sortRosterRows(unpinned, sortColumn, sortDirection),
      unknownClassCount: unknownCount,
    };
  }, [allRows, pinnedRowIds, searchQuery, sortColumn, sortDirection]);

  const handleToggleSource = (sourceId: RosterSourceId) => {
    if (selectedSources.includes(sourceId)) {
      onChangeSelectedSources(selectedSources.filter((id) => id !== sourceId));
    } else {
      onChangeSelectedSources([...selectedSources, sourceId]);
    }
  };

  const handleSelectAllSaved = () => {
    const allIds: RosterSourceId[] = occupiedSlots.map((s) => `slot-${s.slotId}` as RosterSourceId);
    if (cacheCount > 0 && selectedSources.includes('cache')) {
      allIds.unshift('cache');
    }
    onChangeSelectedSources(allIds);
  };

  const handleHeaderSort = (column: ViewerSortColumn) => {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(column);
      setSortDirection(getDefaultSortDirection(column));
    }
  };

  const handleTogglePin = (rowId: string) => {
    setPinnedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) {
        next.delete(rowId);
      } else {
        next.add(rowId);
      }
      return next;
    });
  };

  const handleUnpinAll = () => {
    setPinnedRowIds(new Set());
  };

  const handleExportCsv = () => {
    const displayedRows = [...pinnedRows, ...unpinnedRows];
    if (displayedRows.length === 0) {
      showToast('No units currently displayed to export.', 'warn');
      return;
    }
    downloadViewerCsv(displayedRows, {
      normalized,
      sourceCount: activeSourceEntries.length,
      singleSourceLabel:
        activeSourceEntries.length === 1 ? activeSourceEntries[0].label : undefined,
    });
    showToast(
      `Exported ${displayedRows.length} ${normalized ? 'normalized' : 'raw'} unit(s) to CSV.`,
      'success',
    );
  };

  const renderSortIndicator = (column: ViewerSortColumn) => {
    const isActive = sortColumn === column;
    return (
      <span
        className={`inline-block ml-1 text-[9px] leading-none ${
          isActive ? 'text-amber-300' : 'text-slate-500 group-hover:text-slate-300'
        }`}
      >
        {isActive ? (sortDirection === 'asc' ? '▲' : '▼') : '⇅'}
      </span>
    );
  };

  const renderHeaderCell = (
    column: ViewerSortColumn,
    label: string,
    opts?: {
      align?: 'left' | 'right' | 'center';
      className?: string;
      title?: string;
    },
  ) => {
    const align = opts?.align ?? 'right';
    const isActive = sortColumn === column;
    const justifyClass =
      align === 'left'
        ? 'justify-start text-left'
        : align === 'center'
          ? 'justify-center text-center'
          : 'justify-end text-right';

    return (
      <th
        scope="col"
        title={opts?.title}
        aria-sort={
          isActive ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'
        }
        className={`sticky top-0 z-20 bg-[#15343c] border-b border-[#2b525e] px-2 py-2.5 text-[11px] font-semibold tracking-wide whitespace-nowrap select-none ${
          isActive ? 'text-amber-300' : 'text-slate-100'
        } ${opts?.className ?? ''}`}
      >
        <button
          type="button"
          onClick={() => handleHeaderSort(column)}
          className={`group w-full inline-flex items-center ${justifyClass} hover:text-amber-200 transition cursor-pointer`}
        >
          <span>{label}</span>
          {renderSortIndicator(column)}
        </button>
      </th>
    );
  };

  const renderRow = (row: ComputedRosterRow, idx: number, isPinned: boolean) => {
    const badgeStyle =
      ROSTER_BADGE_STYLES[row.rosterColorIndex % ROSTER_BADGE_STYLES.length];
    const rowBg = isPinned
      ? 'bg-[#1a2b29] hover:bg-[#213633]'
      : idx % 2 === 0
        ? 'bg-[#0b161a] hover:bg-[#13262d]'
        : 'bg-[#0f1d23] hover:bg-[#162b33]';

    const renderStatCell = (statKey: 'hp' | StatKey) => {
      const value = row.stats[statKey];
      const rawValue = row.rawStats[statKey];
      const mod = row.modifiersApplied[statKey];
      const isBoosted = statKey !== 'hp' && Boolean(row.boostedStats?.[statKey]);

      let tooltip: string | undefined;
      if (normalized && rawValue !== null && value !== null) {
        const classLabel = row.className || 'No class';
        tooltip = row.unknownClass
          ? `Raw: ${rawValue} (Class "${classLabel}" not in modifier table — 0 applied)`
          : `Raw ${rawValue} − (${formatSignedModifier(mod)} ${classLabel}) = ${value}`;
      } else if (isBoosted && rawValue !== null) {
        tooltip = `${rawValue} (boosted ▲)`;
      }

      return (
        <td
          key={statKey}
          title={tooltip}
          className="px-2 py-1.5 text-right font-mono tabular-nums text-xs whitespace-nowrap"
        >
          {value === null ? (
            <span className="text-slate-600">—</span>
          ) : (
            <span className={isBoosted ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
              {value}
              {isBoosted && <span className="text-[9px] ml-0.5 align-top">▲</span>}
            </span>
          )}
        </td>
      );
    };

    return (
      <tr
        key={row.rowId}
        className={`border-b border-[#192f37] transition-colors ${rowBg}`}
      >
        {/* Pin button */}
        <td
          className={`px-1.5 py-1.5 text-center whitespace-nowrap ${
            isPinned ? 'border-l-2 border-l-amber-400' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => handleTogglePin(row.rowId)}
            aria-label={isPinned ? `Unpin ${row.unitName}` : `Pin ${row.unitName}`}
            title={isPinned ? 'Unpin unit' : 'Pin unit to top for comparison'}
            className={`p-1 rounded transition cursor-pointer ${
              isPinned
                ? 'text-amber-300 bg-amber-500/15 hover:bg-amber-500/25'
                : 'text-slate-500 hover:text-amber-200 hover:bg-[#1c3640]'
            }`}
          >
            <PinIcon pinned={isPinned} />
          </button>
        </td>

        {/* Index (fixed per-roster original entry order) */}
        <td className="px-2 py-1.5 text-right font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
          {row.index}
        </td>

        {/* Roster Source Name */}
        <td className="px-2 py-1.5 text-left whitespace-nowrap max-w-[165px]">
          <span
            title={row.rosterLabel}
            className={`inline-block max-w-[155px] truncate text-[11px] font-medium px-2 py-0.5 rounded border ${badgeStyle}`}
          >
            {row.rosterLabel}
          </span>
        </td>

        {/* Unit Name */}
        <td className="px-2 py-1.5 text-left whitespace-nowrap">
          <div className="inline-flex items-center gap-1.5">
            <span className="font-serif-fe font-bold text-[13px] text-amber-300">
              {row.unitName}
            </span>
            {row.dupTag && (
              <span className="text-[10px] font-mono px-1 py-0.2 rounded bg-[#182f38] border border-[#2d5361] text-slate-300">
                {row.dupTag}
              </span>
            )}
          </div>
        </td>

        {/* Level */}
        <td className="px-2 py-1.5 text-right font-mono tabular-nums text-xs text-slate-200 whitespace-nowrap">
          {row.level !== null ? row.level : <span className="text-slate-600">—</span>}
        </td>

        {/* Class (with vertical divider matching sheet) */}
        <td className="px-2.5 py-1.5 text-left text-xs text-slate-300 whitespace-nowrap border-r-2 border-[#2a4d59]">
          <div className="inline-flex items-center gap-1.5">
            <span>
              {row.className ? (
                row.className
              ) : (
                <span className="text-slate-600 italic">Missing</span>
              )}
            </span>
            {row.unknownClass && (
              <span
                title={`"${row.className}" was not found in Base Stat Modifiers — 0 modifier subtracted`}
                className="text-[10px] text-amber-400 font-semibold"
              >
                ⚠
              </span>
            )}
          </div>
        </td>

        {/* Total / Lvl */}
        <td
          title={
            row.totalPerLvl !== null
              ? `Exact: ${row.totalPerLvl.toFixed(4)} (${row.total} / ${row.level})`
              : undefined
          }
          className="px-2 py-1.5 text-right font-mono tabular-nums text-xs text-sky-200 whitespace-nowrap"
        >
          {formatDecimal(row.totalPerLvl, 2, true)}
        </td>

        {/* Total */}
        <td
          title={
            row.total !== null
              ? `HP + Str + Mag + Spd + Dex + Def + Res + Lck + Cha = ${row.total}`
              : undefined
          }
          className="px-2 py-1.5 text-right font-mono tabular-nums text-xs font-semibold text-white whitespace-nowrap"
        >
          {row.total !== null ? row.total : <span className="text-slate-600">—</span>}
        </td>

        {/* Offense Phys */}
        <td
          title="Str + Spd + 0.75×Dex + 0.25×Lck"
          className="px-2 py-1.5 text-right font-mono tabular-nums text-xs text-rose-200/95 whitespace-nowrap"
        >
          {formatDecimal(row.offensePhys, 2)}
        </td>

        {/* Offense Mag */}
        <td
          title="Mag + Spd + 0.5×Dex + 0.5×Lck"
          className="px-2 py-1.5 text-right font-mono tabular-nums text-xs text-violet-200/95 whitespace-nowrap"
        >
          {formatDecimal(row.offenseMag, 2)}
        </td>

        {/* Defense */}
        <td
          title="HP + Def + Res"
          className="px-2 py-1.5 text-right font-mono tabular-nums text-xs text-emerald-200/95 whitespace-nowrap border-r border-[#1e3943]"
        >
          {formatDecimal(row.defense, 2)}
        </td>

        {/* HP + 8 Basic Stats */}
        {renderStatCell('hp')}
        {STAT_KEYS.map((statKey) => renderStatCell(statKey))}
      </tr>
    );
  };

  const hasAnyAvailableRoster = cacheCount > 0 || occupiedSlots.length > 0;
  const totalDisplayedCount = pinnedRows.length + unpinnedRows.length;

  return (
    <main className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto p-4 sm:p-5 flex flex-col gap-3">
      {/* Top Toolbar Card */}
      <section className="bg-[#102026] border border-[#243f49] rounded-xl p-3.5 sm:p-4 flex flex-col gap-3 shadow-lg shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Roster Multi-Select & Search */}
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
            {/* Multi-Roster Dropdown */}
            <div ref={pickerRef} className="relative">
              <button
                type="button"
                onClick={() => setPickerOpen((prev) => !prev)}
                className="px-3 py-1.5 bg-[#0b161a] hover:bg-[#152931] border border-[#2d5361] rounded-lg text-xs font-semibold text-slate-100 inline-flex items-center gap-2 transition cursor-pointer"
              >
                <span>
                  Rosters ({activeSourceEntries.length} selected)
                </span>
                <span className="text-[10px] text-amber-300">
                  {pickerOpen ? '▲' : '▼'}
                </span>
              </button>

              {pickerOpen && (
                <div className="absolute left-0 mt-1.5 w-80 max-w-[90vw] bg-[#0e1d23] border border-[#2d5361] rounded-xl shadow-2xl z-40 overflow-hidden">
                  <div className="px-3 py-2 border-b border-[#1e353e] flex items-center justify-between gap-2 bg-[#12262d]">
                    <span className="text-[11px] font-semibold text-amber-300">
                      Select Rosters to Compare
                    </span>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      {occupiedSlots.length > 0 && (
                        <button
                          type="button"
                          onClick={handleSelectAllSaved}
                          className="px-1.5 py-0.5 rounded bg-[#1a3540] hover:bg-[#234553] text-slate-200 transition cursor-pointer"
                        >
                          All Saved
                        </button>
                      )}
                      {selectedSources.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onChangeSelectedSources([])}
                          className="px-1.5 py-0.5 rounded bg-rose-950/70 hover:bg-rose-900/80 text-rose-200 transition cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-80 overflow-y-auto p-1.5 space-y-1 text-xs">
                    {/* Current Cached Roster Option */}
                    <label
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition ${
                        selectedSources.includes('cache')
                          ? 'bg-[#162f38] border-amber-400/60'
                          : 'bg-[#0a1418] border-[#1c333c] hover:border-[#2c4e5b]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedSources.includes('cache')}
                          onChange={() => handleToggleSource('cache')}
                          className="accent-amber-400 rounded cursor-pointer"
                        />
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${ROSTER_DOT_COLORS[0]}`}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-amber-200 truncate">
                            Current Cached Roster
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Live working cache in Extractor
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#14272f] border border-[#24434f] text-slate-300 shrink-0">
                        {cacheCount}
                      </span>
                    </label>

                    {/* Saved Slots Section */}
                    <div className="px-2 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Saved Slots ({occupiedSlots.length} / {MAX_SAVE_SLOTS})
                    </div>

                    {occupiedSlots.length === 0 ? (
                      <div className="px-3 py-4 text-center text-[11px] text-slate-500 border border-dashed border-[#203942] rounded-lg">
                        No save slots occupied yet. Save a roster or import JSON on the{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setPickerOpen(false);
                            onNavigateToSavedRosters();
                          }}
                          className="text-amber-300 underline hover:text-amber-200 cursor-pointer"
                        >
                          Saved Rosters
                        </button>{' '}
                        page.
                      </div>
                    ) : (
                      occupiedSlots.map((slot) => {
                        const sourceId: RosterSourceId = `slot-${slot.slotId}`;
                        const isChecked = selectedSources.includes(sourceId);
                        const colorIdx = getColorIndexForSource(sourceId);
                        return (
                          <label
                            key={sourceId}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border cursor-pointer transition ${
                              isChecked
                                ? 'bg-[#162f38] border-amber-400/60'
                                : 'bg-[#0a1418] border-[#1c333c] hover:border-[#2c4e5b]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleSource(sourceId)}
                                className="accent-amber-400 rounded cursor-pointer"
                              />
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${ROSTER_DOT_COLORS[colorIdx]}`}
                              />
                              <div className="min-w-0">
                                <div className="text-slate-100 font-medium truncate">
                                  <span className="font-mono text-[10px] text-amber-300/90 mr-1.5">
                                    #{slot.slotId}
                                  </span>
                                  {slot.name}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {formatSlotTimestamp(slot.savedAt)}
                                </div>
                              </div>
                            </div>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 shrink-0">
                              {slot.unitCount}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Search Input */}
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search unit, class, or roster..."
                className="w-full bg-[#0a1418] border border-[#243f49] focus:border-amber-400 focus:outline-none rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* Right: Normalize Stats Toggle & Pin Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {pinnedRows.length > 0 && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200">
                <PinIcon pinned />
                <span className="font-medium">{pinnedRows.length} pinned</span>
                <button
                  type="button"
                  onClick={handleUnpinAll}
                  className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-[#0c181d] hover:bg-[#183039] text-slate-200 transition cursor-pointer"
                >
                  Unpin All
                </button>
              </div>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={normalized}
              onClick={() => setNormalized((prev) => !prev)}
              title="Subtract each unit's class Base Stat Modifiers from HP and Str–Cha, then recalculate Total, Total/Lvl, Offense Phys, Offense Mag, and Defense."
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                normalized
                  ? 'bg-emerald-600/25 border-emerald-400/60 text-emerald-200'
                  : 'bg-[#0b161a] border-[#243f49] text-slate-300 hover:border-[#355c6a] hover:text-white'
              }`}
            >
              <span
                className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                  normalized ? 'bg-emerald-500 justify-end' : 'bg-[#203942] justify-start'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white shadow" />
              </span>
              <span>Normalize Stats</span>
            </button>

            <button
              type="button"
              disabled={totalDisplayedCount === 0}
              onClick={handleExportCsv}
              title={
                totalDisplayedCount > 0
                  ? `Export ${totalDisplayedCount} currently shown ${normalized ? 'normalized' : 'raw'} unit(s) to CSV`
                  : 'Select a roster with units to export CSV'
              }
              className="px-3 py-1.5 bg-teal-600/25 hover:bg-teal-600/40 border border-teal-400/50 text-teal-200 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            >
              Download CSV
            </button>
          </div>
        </div>

        {/* Active Roster Chips + Meta Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1c333c] text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {activeSourceEntries.length === 0 ? (
              <span className="text-slate-500 italic">
                No rosters selected — choose one or more rosters above.
              </span>
            ) : (
              activeSourceEntries.map((entry) => {
                const badgeStyle =
                  ROSTER_BADGE_STYLES[entry.colorIndex % ROSTER_BADGE_STYLES.length];
                const count = Object.keys(entry.roster).length;
                return (
                  <span
                    key={entry.sourceId}
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-medium ${badgeStyle}`}
                  >
                    <span>{entry.shortLabel}</span>
                    <span className="font-mono text-[10px] opacity-80">({count})</span>
                    <button
                      type="button"
                      onClick={() => handleToggleSource(entry.sourceId)}
                      aria-label={`Remove ${entry.label}`}
                      className="ml-0.5 opacity-75 hover:opacity-100 font-bold leading-none cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-slate-400">
            {normalized && unknownClassCount > 0 && (
              <span
                title="One or more units have a class name that does not match Base Stat Modifiers, so 0 was subtracted."
                className="text-amber-300"
              >
                ⚠ {unknownClassCount} unit(s) with unmatched class
              </span>
            )}
            <span>
              Showing <strong className="text-slate-200">{totalDisplayedCount}</strong> of{' '}
              <strong className="text-slate-200">{allRows.length}</strong> unit(s)
              {normalized ? ' • Normalized' : ' • Raw'}
            </span>
          </div>
        </div>
      </section>

      {/* Main Full-Height Table Container */}
      <section className="flex-1 min-h-0 bg-[#102026] border border-[#243f49] rounded-xl flex flex-col overflow-hidden shadow-lg">
        {activeSourceEntries.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-3">
            <p className="font-serif-fe text-base text-amber-300 font-bold">
              {hasAnyAvailableRoster ? 'No Roster Selected' : 'No Rosters Available Yet'}
            </p>
            <p className="text-xs text-slate-400 max-w-md">
              {hasAnyAvailableRoster
                ? 'Open the Rosters dropdown above to select your Current Cached Roster and/or one or more Saved Slots for side-by-side comparison.'
                : 'Scan units in the Unit Stat Extractor or import a roster JSON file on the Saved Rosters page to inspect them here.'}
            </p>
            {!hasAnyAvailableRoster && (
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <button
                  type="button"
                  onClick={onNavigateToExtractor}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition cursor-pointer"
                >
                  Go to Unit Stat Extractor
                </button>
                <button
                  type="button"
                  onClick={onNavigateToSavedRosters}
                  className="px-3.5 py-1.5 rounded-lg bg-[#19313a] hover:bg-[#22424e] border border-[#2d5361] text-slate-100 font-semibold text-xs transition cursor-pointer"
                >
                  Go to Saved Rosters
                </button>
              </div>
            )}
          </div>
        ) : allRows.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-2">
            <p className="font-serif-fe text-sm text-amber-300 font-bold">
              Selected Roster Is Empty
            </p>
            <p className="text-xs text-slate-400">
              Add units in the Unit Stat Extractor or select a saved slot from the Rosters menu
              above.
            </p>
          </div>
        ) : (
          <div className="relative flex-1 min-h-[380px]">
            <div className="max-h-[70vh] lg:max-h-none lg:absolute lg:inset-0 overflow-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      title="Pin units to top for direct comparison"
                      className="sticky top-0 z-20 bg-[#15343c] border-b border-[#2b525e] px-2 py-2.5 text-center text-[11px] font-semibold text-slate-300 w-9 whitespace-nowrap"
                    >
                      <span className="sr-only">Pin</span>
                      <span className="inline-flex justify-center text-slate-400">
                        <PinIcon pinned={false} />
                      </span>
                    </th>
                    {renderHeaderCell('index', 'Index', {
                      align: 'right',
                      title: 'Original entry order within each roster',
                    })}
                    {renderHeaderCell('roster', 'Roster', {
                      align: 'left',
                      title: 'Source save slot or Cached Roster',
                    })}
                    {renderHeaderCell('unit', 'Unit', {
                      align: 'left',
                    })}
                    {renderHeaderCell('level', 'Level', {
                      align: 'right',
                    })}
                    {renderHeaderCell('class', 'Class', {
                      align: 'left',
                      className: 'border-r-2 border-r-[#2a4d59] px-2.5',
                    })}
                    {renderHeaderCell('totalPerLvl', 'Total/Lvl', {
                      align: 'right',
                      title: 'Total / Level',
                    })}
                    {renderHeaderCell('total', 'Total', {
                      align: 'right',
                      title: 'HP + Str + Mag + Spd + Dex + Def + Res + Lck + Cha',
                    })}
                    {renderHeaderCell('offensePhys', 'Offense Phys', {
                      align: 'right',
                      title: 'Str + Spd + 0.75×Dex + 0.25×Lck',
                    })}
                    {renderHeaderCell('offenseMag', 'Offense Mag', {
                      align: 'right',
                      title: 'Mag + Spd + 0.5×Dex + 0.5×Lck',
                    })}
                    {renderHeaderCell('defense', 'Defense', {
                      align: 'right',
                      title: 'HP + Def + Res',
                      className: 'border-r border-r-[#264752]',
                    })}
                    {renderHeaderCell('hp', 'HP', { align: 'right' })}
                    {STAT_KEYS.map((statKey) =>
                      renderHeaderCell(statKey, STAT_LABELS[statKey], { align: 'right' }),
                    )}
                  </tr>
                </thead>

                <tbody>
                  {/* Pinned Section (stays visible even while searching) */}
                  {pinnedRows.map((row, idx) => renderRow(row, idx, true))}

                  {/* Divider between Pinned & Unpinned */}
                  {pinnedRows.length > 0 && (
                    <tr className="bg-[#13262e] border-y-2 border-amber-400/50">
                      <td
                        colSpan={20}
                        className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300/90"
                      >
                        Pinned above ({pinnedRows.length}) —{' '}
                        <span className="text-slate-400 normal-case font-normal">
                          {unpinnedRows.length} remaining unit(s)
                          {searchQuery.trim() ? ` matching "${searchQuery.trim()}"` : ''}
                        </span>
                      </td>
                    </tr>
                  )}

                  {/* Unpinned Rows */}
                  {unpinnedRows.length > 0 ? (
                    unpinnedRows.map((row, idx) => renderRow(row, idx, false))
                  ) : pinnedRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={20}
                        className="px-4 py-10 text-center text-xs text-slate-500"
                      >
                        No units match “{searchQuery}”.
                      </td>
                    </tr>
                  ) : searchQuery.trim() ? (
                    <tr>
                      <td
                        colSpan={20}
                        className="px-4 py-6 text-center text-xs text-slate-500"
                      >
                        No unpinned units match “{searchQuery}” (pinned units remain shown above).
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
