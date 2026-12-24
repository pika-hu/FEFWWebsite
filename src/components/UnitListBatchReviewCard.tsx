import { STAT_KEYS, STAT_LABELS } from '../data/rois';
import {
  findUnitEntriesByName,
  hasUnitBasicStats,
  hasUnitStatus,
  isSameBasicStats,
  isSameStatus,
} from '../services/rosterStore';
import {
  editableStatsToUnitStats,
  type ExtractedBasicStatsRow,
  type ExtractedStatusRow,
  type UnitListExtractionResult,
} from '../services/unitListOcr';
import type { RosterCache, StatKey } from '../types/unit';

type RowMergeIntent = 'new' | 'completes' | 'updates' | 'duplicate';

function getStatusRowMergeIntent(
  row: ExtractedStatusRow,
  roster: RosterCache,
  allowDuplicates: boolean,
): RowMergeIntent {
  const entries = findUnitEntriesByName(roster, row.name);
  if (entries.length === 0) return 'new';
  if (entries.some(([, u]) => !hasUnitStatus(u))) return 'completes';
  if (allowDuplicates) {
    const isExact = entries.some(([, u]) =>
      isSameStatus(u, {
        class: row.unitClass.trim() || 'Unknown',
        lv: row.lv ?? 1,
        hp: row.hp ?? 0,
      }),
    );
    return isExact ? 'duplicate' : 'new';
  }
  return 'updates';
}

function getBasicStatsRowMergeIntent(
  row: ExtractedBasicStatsRow,
  roster: RosterCache,
  allowDuplicates: boolean,
): RowMergeIntent {
  const entries = findUnitEntriesByName(roster, row.name);
  if (entries.length === 0) return 'new';
  if (entries.some(([, u]) => !hasUnitBasicStats(u))) return 'completes';
  if (allowDuplicates) {
    const stats = editableStatsToUnitStats(row.stats);
    const statSum = Object.values(stats).reduce((a, b) => a + b, 0);
    const rating = row.rating ?? statSum;
    const isExact = entries.some(([, u]) =>
      isSameBasicStats(u, {
        rating,
        stats,
        boostedStats: row.boostedStats,
      }),
    );
    return isExact ? 'duplicate' : 'new';
  }
  return 'updates';
}

const INTENT_BADGE: Record<RowMergeIntent, { label: string; classes: string }> = {
  new: {
    label: 'New',
    classes: 'bg-sky-950/80 border-sky-500/40 text-sky-300',
  },
  completes: {
    label: 'Completes',
    classes: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300',
  },
  updates: {
    label: 'Updates',
    classes: 'bg-amber-950/70 border-amber-500/40 text-amber-300',
  },
  duplicate: {
    label: 'Exact Match',
    classes: 'bg-slate-800/80 border-slate-600 text-slate-400',
  },
};

interface UnitListBatchReviewCardProps {
  extraction: UnitListExtractionResult | null;
  roster: RosterCache;
  allowDuplicates: boolean;
  selectedRow: number;
  scanStatusText: string;
  onSelectRow: (rowIndex: number) => void;
  onToggleRowSelected: (rowIndex: number, checked: boolean) => void;
  onSelectAllValid: () => void;
  onSelectAllPopulated: (checked: boolean) => void;
  onUpdateStatusRow: (rowIndex: number, patch: Partial<ExtractedStatusRow>) => void;
  onUpdateBasicStatsRow: (
    rowIndex: number,
    patch: Partial<Omit<ExtractedBasicStatsRow, 'stats'>> & {
      statPatch?: { key: StatKey; value: number | null };
    },
  ) => void;
  onMergeSelected: () => void;
  onDiscardBatch: () => void;
}

function parseOptionalInt(raw: string): number | null {
  if (raw.trim() === '') return null;
  const parsed = parseInt(raw, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export function UnitListBatchReviewCard({
  extraction,
  roster,
  allowDuplicates,
  selectedRow,
  scanStatusText,
  onSelectRow,
  onToggleRowSelected,
  onSelectAllValid,
  onSelectAllPopulated,
  onUpdateStatusRow,
  onUpdateBasicStatsRow,
  onMergeSelected,
  onDiscardBatch,
}: UnitListBatchReviewCardProps) {
  const populatedRows = extraction
    ? extraction.rows.filter((r) => !r.empty && !r.skipped)
    : [];
  const skippedCount = extraction
    ? extraction.rows.filter((r) => Boolean(r.skipped)).length
    : 0;
  const validCount = populatedRows.filter((r) => r.valid).length;
  const selectedRows = populatedRows.filter((r) => r.selected);
  const selectedCount = selectedRows.length;
  const allPopulatedSelected =
    populatedRows.length > 0 && selectedCount === populatedRows.length;

  // Summarize merge intents for selected rows
  const intentSummary = { new: 0, completes: 0, updates: 0, duplicate: 0 };
  if (extraction) {
    if (extraction.tab === 'status') {
      for (const r of extraction.rows) {
        if (r.empty || r.skipped || !r.selected || !r.name.trim()) continue;
        intentSummary[getStatusRowMergeIntent(r, roster, allowDuplicates)]++;
      }
    } else {
      for (const r of extraction.rows) {
        if (r.empty || r.skipped || !r.selected || !r.name.trim()) continue;
        intentSummary[getBasicStatsRowMergeIntent(r, roster, allowDuplicates)]++;
      }
    }
  }

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-4 space-y-3 shadow-lg">
      {/* Header & Primary Batch Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#203942] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif-fe text-base font-bold text-amber-300">
              Batch Staging Table
            </h2>
            {extraction && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-[#182e36] text-slate-200 font-medium">
                {extraction.tab === 'status' ? 'Status Tab' : 'Basic Stats Tab'}
              </span>
            )}
            {skippedCount > 0 && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-teal-950/70 border border-teal-500/40 text-teal-300">
                {skippedCount} overlap{skippedCount === 1 ? '' : 's'} skipped
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {scanStatusText}
            {extraction && selectedCount > 0 && (
              <span className="ml-2 text-slate-300">
                • Selected:{' '}
                {[
                  intentSummary.new > 0 ? `${intentSummary.new} new` : null,
                  intentSummary.completes > 0 ? `${intentSummary.completes} completes` : null,
                  intentSummary.updates > 0 ? `${intentSummary.updates} updates` : null,
                  intentSummary.duplicate > 0 ? `${intentSummary.duplicate} exact match` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {extraction && populatedRows.length > 0 && (
            <>
              <button
                type="button"
                onClick={onSelectAllValid}
                className="px-2.5 py-1.5 bg-[#182f37] hover:bg-[#22414c] border border-[#2c515e] text-slate-200 text-xs font-medium rounded-lg transition cursor-pointer"
              >
                Select Valid ({validCount})
              </button>
              <button
                type="button"
                onClick={onDiscardBatch}
                className="px-2.5 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/60 text-rose-200 text-xs font-medium rounded-lg transition cursor-pointer"
              >
                Clear
              </button>
            </>
          )}
          <button
            type="button"
            disabled={!extraction || selectedCount === 0}
            onClick={onMergeSelected}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-semibold rounded-lg transition shadow cursor-pointer"
          >
            Merge Selected ({selectedCount})
          </button>
        </div>
      </div>

      {/* Empty States or Editable Table */}
      {!extraction ? (
        <div className="text-center py-6 px-3 border border-dashed border-[#213a44] rounded-lg text-xs text-slate-500">
          Paste a <span className="text-slate-300">Status</span> or{' '}
          <span className="text-slate-300">Basic Stats</span> screenshot above to stage up to 11
          units for inline review and batch merging.
        </div>
      ) : populatedRows.length === 0 ? (
        <div className="text-center py-6 px-3 border border-dashed border-[#213a44] rounded-lg text-xs text-slate-500">
          {skippedCount > 0
            ? `All ${skippedCount} visible rows were already recorded in this live session. Scroll to reveal new units or click "Capture Page Now" to force a rescan.`
            : 'No populated rows detected. Check viewport alignment or contrast delta.'}
        </div>
      ) : extraction.tab === 'status' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#203942] text-[11px] text-slate-400">
                <th className="py-1.5 pr-2 w-6">
                  <input
                    type="checkbox"
                    aria-label="Select all rows"
                    checked={allPopulatedSelected}
                    onChange={(e) => onSelectAllPopulated(e.target.checked)}
                    className="accent-emerald-400 rounded cursor-pointer"
                  />
                </th>
                <th className="py-1.5 pr-2 w-6">#</th>
                <th className="py-1.5 pr-2">Name</th>
                <th className="py-1.5 pr-2">Class</th>
                <th className="py-1.5 pr-2 w-16 text-right">HP</th>
                <th className="py-1.5 pr-2 w-14 text-right">Lv</th>
                <th className="py-1.5 pr-2 text-center">Merge</th>
                <th className="py-1.5 text-right">Check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#182c33]">
              {extraction.rows
                .filter((r) => !r.empty && !r.skipped)
                .map((row) => {
                  const intent = getStatusRowMergeIntent(row, roster, allowDuplicates);
                  const badge = INTENT_BADGE[intent];
                  const isFocused = selectedRow === row.rowIndex;

                  return (
                    <tr
                      key={row.rowIndex}
                      onClick={() => onSelectRow(row.rowIndex)}
                      className={`transition ${
                        isFocused
                          ? 'bg-[#152a33]'
                          : !row.valid
                            ? 'bg-amber-950/20 hover:bg-[#13252d]'
                            : 'hover:bg-[#13252d]'
                      }`}
                    >
                      <td className="py-1.5 pr-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) => onToggleRowSelected(row.rowIndex, e.target.checked)}
                          className="accent-emerald-400 rounded cursor-pointer"
                        />
                      </td>
                      <td className="py-1.5 pr-2 text-slate-500 font-mono text-[11px]">
                        {row.rowIndex + 1}
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="text"
                          value={row.name}
                          onFocus={() => onSelectRow(row.rowIndex)}
                          onChange={(e) =>
                            onUpdateStatusRow(row.rowIndex, { name: e.target.value })
                          }
                          className="w-28 sm:w-32 bg-[#091216] border border-[#233f4a] focus:border-amber-400 focus:outline-none rounded px-2 py-1 text-amber-300 font-semibold text-xs"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="text"
                          value={row.unitClass}
                          onFocus={() => onSelectRow(row.rowIndex)}
                          onChange={(e) =>
                            onUpdateStatusRow(row.rowIndex, { unitClass: e.target.value })
                          }
                          className="w-32 sm:w-36 bg-[#091216] border border-[#233f4a] focus:border-amber-400 focus:outline-none rounded px-2 py-1 text-slate-100 text-xs"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="number"
                          min={1}
                          max={150}
                          value={row.hp ?? ''}
                          onFocus={() => onSelectRow(row.rowIndex)}
                          onChange={(e) =>
                            onUpdateStatusRow(row.rowIndex, {
                              hp: parseOptionalInt(e.target.value),
                            })
                          }
                          className="w-14 bg-[#091216] border border-[#233f4a] focus:border-amber-400 focus:outline-none rounded px-1.5 py-1 text-right font-mono text-emerald-300 text-xs"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="number"
                          min={1}
                          max={99}
                          value={row.lv ?? ''}
                          onFocus={() => onSelectRow(row.rowIndex)}
                          onChange={(e) =>
                            onUpdateStatusRow(row.rowIndex, {
                              lv: parseOptionalInt(e.target.value),
                            })
                          }
                          className="w-12 bg-[#091216] border border-[#233f4a] focus:border-amber-400 focus:outline-none rounded px-1.5 py-1 text-right font-mono text-amber-200 text-xs"
                        />
                      </td>
                      <td className="py-1.5 pr-2 text-center">
                        {row.name.trim() ? (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-medium whitespace-nowrap ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-1.5 text-right whitespace-nowrap">
                        {row.valid ? (
                          <span className="text-emerald-400 font-semibold">✓ OK</span>
                        ) : (
                          <span className="text-amber-400 text-[11px]" title={row.warnings.join(', ')}>
                            ⚠ {row.warnings[0]}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-[#203942] text-slate-400">
                <th className="py-1.5 pr-1.5 w-5">
                  <input
                    type="checkbox"
                    aria-label="Select all rows"
                    checked={allPopulatedSelected}
                    onChange={(e) => onSelectAllPopulated(e.target.checked)}
                    className="accent-emerald-400 rounded cursor-pointer"
                  />
                </th>
                <th className="py-1.5 pr-1.5">#</th>
                <th className="py-1.5 pr-1.5">Name</th>
                {STAT_KEYS.map((k) => (
                  <th key={k} className="py-1.5 px-0.5 text-center">
                    {STAT_LABELS[k]}
                  </th>
                ))}
                <th className="py-1.5 px-1 text-center text-amber-300">Rat</th>
                <th className="py-1.5 px-1 text-center">Merge</th>
                <th className="py-1.5 pl-1 text-right">Check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#182c33]">
              {extraction.rows
                .filter((r) => !r.empty && !r.skipped)
                .map((row) => {
                  const intent = getBasicStatsRowMergeIntent(row, roster, allowDuplicates);
                  const badge = INTENT_BADGE[intent];
                  const isFocused = selectedRow === row.rowIndex;

                  return (
                    <tr
                      key={row.rowIndex}
                      onClick={() => onSelectRow(row.rowIndex)}
                      className={`transition ${
                        isFocused
                          ? 'bg-[#152a33]'
                          : !row.valid
                            ? 'bg-amber-950/25 hover:bg-[#13252d]'
                            : 'hover:bg-[#13252d]'
                      }`}
                    >
                      <td className="py-1 pr-1.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) => onToggleRowSelected(row.rowIndex, e.target.checked)}
                          className="accent-emerald-400 rounded cursor-pointer"
                        />
                      </td>
                      <td className="py-1 pr-1.5 text-slate-500 font-mono">{row.rowIndex + 1}</td>
                      <td className="py-1 pr-1.5">
                        <input
                          type="text"
                          value={row.name}
                          onFocus={() => onSelectRow(row.rowIndex)}
                          onChange={(e) =>
                            onUpdateBasicStatsRow(row.rowIndex, { name: e.target.value })
                          }
                          className="w-24 bg-[#091216] border border-[#233f4a] focus:border-amber-400 focus:outline-none rounded px-1.5 py-0.5 text-amber-300 font-semibold text-[11px]"
                        />
                      </td>
                      {STAT_KEYS.map((k) => {
                        const isBoosted = Boolean(row.boostedStats[k]);
                        return (
                          <td key={k} className="py-1 px-0.5">
                            <input
                              type="number"
                              min={0}
                              max={99}
                              title={isBoosted ? `${STAT_LABELS[k]} (boosted ▲)` : STAT_LABELS[k]}
                              value={row.stats[k] ?? ''}
                              onFocus={() => onSelectRow(row.rowIndex)}
                              onChange={(e) =>
                                onUpdateBasicStatsRow(row.rowIndex, {
                                  statPatch: { key: k, value: parseOptionalInt(e.target.value) },
                                })
                              }
                              className={`no-spinners w-10 bg-[#091216] border focus:border-amber-400 focus:outline-none rounded px-1 py-0.5 text-right font-mono text-[11px] ${
                                isBoosted
                                  ? 'border-amber-500/50 text-amber-300 font-semibold'
                                  : 'border-[#233f4a] text-slate-100'
                              }`}
                            />
                          </td>
                        );
                      })}
                      <td className="py-1 px-1">
                        <input
                          type="number"
                          min={0}
                          max={999}
                          value={row.rating ?? ''}
                          onFocus={() => onSelectRow(row.rowIndex)}
                          onChange={(e) =>
                            onUpdateBasicStatsRow(row.rowIndex, {
                              rating: parseOptionalInt(e.target.value),
                            })
                          }
                          className={`no-spinners w-12 bg-[#112026] border focus:border-amber-400 focus:outline-none rounded px-1 py-0.5 text-right font-mono font-bold text-[11px] ${
                            row.ratingVerified
                              ? 'border-amber-500/40 text-amber-300'
                              : 'border-rose-500/60 text-rose-300'
                          }`}
                        />
                      </td>
                      <td className="py-1 px-1 text-center">
                        {row.name.trim() ? (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-medium whitespace-nowrap ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-1 pl-1 text-right whitespace-nowrap">
                        {row.valid ? (
                          <span className="text-emerald-400 font-semibold">✓</span>
                        ) : (
                          <span className="text-amber-400 font-mono" title={row.warnings.join(', ')}>
                            ⚠ {row.statSum}/{row.rating ?? '?'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
