import { useEffect, useRef, useState } from 'react';
import { STAT_KEYS, STAT_LABELS } from '../data/rois';
import {
  getUnitCompleteness,
  hasUnitBasicStats,
  hasUnitStatus,
  isUnitComplete,
} from '../services/rosterStore';
import type { RosterCache, SavedUnit } from '../types/unit';

type RosterFilter = 'all' | 'complete' | 'incomplete';

interface RosterPanelProps {
  roster: RosterCache;
  onEditUnit: (unit: SavedUnit, entryKey: string) => void;
  onRemoveUnit: (entryKey: string) => void;
  onSaveRoster: () => void;
  onLoadRoster: () => void;
  onCopyJson: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onClearCache: () => void;
}

export function RosterPanel({
  roster,
  onEditUnit,
  onRemoveUnit,
  onSaveRoster,
  onLoadRoster,
  onCopyJson,
  onExportJson,
  onExportCsv,
  onClearCache,
}: RosterPanelProps) {
  const [filter, setFilter] = useState<RosterFilter>('all');
  const [clearArmed, setClearArmed] = useState(false);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const handleClearClick = () => {
    if (!clearArmed) {
      setClearArmed(true);
      clearTimerRef.current = window.setTimeout(() => {
        setClearArmed(false);
        clearTimerRef.current = null;
      }, 3000);
      return;
    }

    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    setClearArmed(false);
    onClearCache();
  };

  const allEntries = Object.entries(roster).sort(([keyA, a], [keyB, b]) => {
    const nameCmp = a.name.localeCompare(b.name);
    if (nameCmp !== 0) return nameCmp;
    const lvCmp = (a.lv ?? 0) - (b.lv ?? 0);
    if (lvCmp !== 0) return lvCmp;
    return keyA.localeCompare(keyB, undefined, { numeric: true });
  });

  // Track how many entries share each character name (case-insensitive) to show subtle duplicate tags
  const nameCounts = new Map<string, number>();
  for (const [, u] of allEntries) {
    const lower = u.name.toLowerCase();
    nameCounts.set(lower, (nameCounts.get(lower) ?? 0) + 1);
  }

  const incompleteCount = allEntries.filter(([, u]) => !isUnitComplete(u)).length;
  const completeCount = allEntries.length - incompleteCount;

  useEffect(() => {
    if (incompleteCount === 0 && filter !== 'all') {
      setFilter('all');
    }
  }, [incompleteCount, filter]);

  const activeFilter: RosterFilter = incompleteCount === 0 ? 'all' : filter;

  const filteredEntries = allEntries.filter(([, u]) => {
    if (activeFilter === 'complete') return isUnitComplete(u);
    if (activeFilter === 'incomplete') return !isUnitComplete(u);
    return true;
  });

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-4 flex-1 flex flex-col min-h-0">
      <div className="flex flex-col gap-2 mb-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-serif-fe text-sm font-bold text-slate-200">
              Cached Roster (<span className="text-amber-300">{allEntries.length}</span>)
            </h2>
            {incompleteCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-amber-300">
                {incompleteCount} partial
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onSaveRoster}
              className="px-2.5 py-1 bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-emerald-200 rounded-md text-[11px] font-medium transition cursor-pointer"
            >
              Save Roster
            </button>
            <button
              type="button"
              onClick={onLoadRoster}
              className="px-2.5 py-1 bg-sky-700/30 hover:bg-sky-700/45 border border-sky-500/50 text-sky-200 rounded-md text-[11px] font-medium transition cursor-pointer"
            >
              Load Roster
            </button>
            <button
              type="button"
              onClick={onCopyJson}
              className="px-2.5 py-1 bg-[#19313a] hover:bg-[#22424e] border border-[#2d5361] text-slate-200 rounded-md text-[11px] font-medium transition cursor-pointer"
            >
              Copy JSON
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 rounded-md text-[11px] font-medium transition cursor-pointer"
            >
              Download JSON
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="px-2.5 py-1 bg-teal-600/25 hover:bg-teal-600/40 border border-teal-400/50 text-teal-200 rounded-md text-[11px] font-medium transition cursor-pointer"
            >
              Download CSV
            </button>
            <button
              type="button"
              onClick={handleClearClick}
              title={clearArmed ? 'Click again to clear the active Cached Roster' : undefined}
              className={`inline-grid place-items-center px-2.5 py-1 border rounded-md text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
                clearArmed
                  ? 'bg-rose-700 hover:bg-rose-600 border-rose-500 text-white'
                  : 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-800/60 text-rose-200'
              }`}
            >
              <span
                aria-hidden={clearArmed}
                className={`col-start-1 row-start-1 ${clearArmed ? 'invisible' : ''}`}
              >
                Clear Cached Roster
              </span>
              <span
                aria-hidden={!clearArmed}
                className={`col-start-1 row-start-1 ${clearArmed ? '' : 'invisible'}`}
              >
                Confirm Clear?
              </span>
            </button>
          </div>
        </div>

        {allEntries.length > 0 && incompleteCount > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#1c333c]">
            <div className="inline-flex rounded bg-[#0b161a] border border-[#203942] p-0.5 text-[10px]">
              {(
                [
                  { id: 'all', label: `All (${allEntries.length})` },
                  { id: 'complete', label: `Complete (${completeCount})` },
                  { id: 'incomplete', label: `Partial (${incompleteCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2 py-0.5 rounded transition cursor-pointer ${
                    filter === tab.id
                      ? 'bg-[#1c3640] text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-400 font-mono">localStorage</span>
          </div>
        )}
      </div>

      <div className={`relative flex-1 ${allEntries.length > 0 ? 'min-h-[340px]' : ''}`}>
        <div className="space-y-2 max-h-[420px] lg:max-h-none lg:absolute lg:inset-0 overflow-y-auto pr-1">
          {allEntries.length === 0 ? (
            <div className="text-center py-6 px-3 border border-dashed border-[#213a44] rounded-lg text-xs text-slate-500">
              No characters saved yet. Paste a screenshot above and click{' '}
              <span className="text-slate-300">Save Unit to Local Cache</span>.
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="text-center py-6 px-3 border border-dashed border-[#213a44] rounded-lg text-xs text-slate-500">
              No characters match the current filter.
            </div>
          ) : (
            filteredEntries.map(([entryKey, u]) => {
              const completeness = getUnitCompleteness(u);
              const statusPresent = hasUnitStatus(u);
              const statsPresent = hasUnitBasicStats(u);
              const hasDuplicates = (nameCounts.get(u.name.toLowerCase()) ?? 0) > 1;
              const dupSuffixMatch = entryKey.match(/#\d+$/);
              const dupTag = hasDuplicates ? (dupSuffixMatch ? dupSuffixMatch[0] : '#1') : null;

              return (
                <div
                  key={entryKey}
                  className="bg-[#0b161a] border border-[#203942] hover:border-[#325764] rounded-lg p-2.5 transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-serif-fe font-bold text-sm text-amber-300">
                          {u.name}
                        </span>
                        {dupTag && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#182f38] border border-[#2d5361] text-slate-300">
                            {dupTag}
                          </span>
                        )}
                        {statusPresent ? (
                          <>
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#162b33] text-slate-300">
                              {u.class || 'Unknown'}
                            </span>
                            <span className="text-[11px] text-slate-400">Lv.{u.lv ?? '—'}</span>
                          </>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-amber-300">
                            Needs Status
                          </span>
                        )}
                        {completeness === 'missing-stats' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-500/40 text-sky-300">
                            Needs Basic Stats
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5">
                        <span className={statusPresent ? 'text-emerald-300' : 'text-slate-500'}>
                          HP {statusPresent && u.hp !== undefined ? u.hp : '—'}
                        </span>
                        {statsPresent && u.rating !== undefined ? (
                          <span className={u.ratingVerified ? 'text-amber-300' : 'text-amber-500'}>
                            Rating {u.rating}
                            {u.boostedStats?.rating ? '▲' : ''} {u.ratingVerified ? '✓' : '⚠'}
                          </span>
                        ) : (
                          <span className="text-slate-500">Rating —</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditUnit(u, entryKey)}
                        title="Load into editor"
                        className="px-2 py-1 text-[11px] bg-[#162d35] hover:bg-[#20404b] text-slate-200 rounded cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveUnit(entryKey)}
                        title="Delete entry"
                        className="px-2 py-1 text-[11px] bg-rose-950/60 hover:bg-rose-900 text-rose-300 rounded cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {statsPresent && u.stats ? (
                    <div className="grid grid-cols-4 gap-1 mt-2 pt-2 border-t border-[#182c33] text-[11px] font-mono text-slate-300">
                      {STAT_KEYS.map((statKey) => {
                        const isBoosted = Boolean(u.boostedStats?.[statKey]);
                        return (
                          <div key={statKey}>
                            {STAT_LABELS[statKey]}:
                            <span
                              className={`font-semibold ${
                                isBoosted ? 'text-amber-300' : 'text-white'
                              }`}
                            >
                              {u.stats![statKey]}
                              {isBoosted ? '▲' : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-2 pt-2 border-t border-[#182c33] text-[11px] text-slate-500 italic">
                      Basic Stats pending — scan the Unit List Basic Stats tab to merge.
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
