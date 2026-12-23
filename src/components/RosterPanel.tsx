import { useEffect, useState } from 'react';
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
  onEditUnit: (unit: SavedUnit) => void;
  onRemoveUnit: (name: string) => void;
}

export function RosterPanel({ roster, onEditUnit, onRemoveUnit }: RosterPanelProps) {
  const [filter, setFilter] = useState<RosterFilter>('all');

  const allUnits = Object.values(roster).sort((a, b) => a.name.localeCompare(b.name));
  const incompleteCount = allUnits.filter((u) => !isUnitComplete(u)).length;
  const completeCount = allUnits.length - incompleteCount;

  useEffect(() => {
    if (incompleteCount === 0 && filter !== 'all') {
      setFilter('all');
    }
  }, [incompleteCount, filter]);

  const activeFilter: RosterFilter = incompleteCount === 0 ? 'all' : filter;

  const filteredUnits = allUnits.filter((u) => {
    if (activeFilter === 'complete') return isUnitComplete(u);
    if (activeFilter === 'incomplete') return !isUnitComplete(u);
    return true;
  });

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-4 flex-1 flex flex-col min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 shrink-0">
        <div className="flex items-center gap-2">
          <h2 className="font-serif-fe text-sm font-bold text-slate-200">
            Cached Roster (<span className="text-amber-300">{allUnits.length}</span>)
          </h2>
          {incompleteCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-amber-300">
              {incompleteCount} partial
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {allUnits.length > 0 && incompleteCount > 0 && (
            <div className="inline-flex rounded bg-[#0b161a] border border-[#203942] p-0.5 text-[10px]">
              {(
                [
                  { id: 'all', label: `All (${allUnits.length})` },
                  { id: 'complete', label: `Complete (${completeCount})` },
                  { id: 'incomplete', label: `Partial (${incompleteCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-1.5 py-0.5 rounded transition cursor-pointer ${
                    filter === tab.id
                      ? 'bg-[#1c3640] text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
          <span className="text-[11px] text-slate-400 font-mono">localStorage</span>
        </div>
      </div>

      <div className={`relative flex-1 ${allUnits.length > 0 ? 'min-h-[340px]' : ''}`}>
        <div className="space-y-2 max-h-[420px] lg:max-h-none lg:absolute lg:inset-0 overflow-y-auto pr-1">
          {allUnits.length === 0 ? (
            <div className="text-center py-6 px-3 border border-dashed border-[#213a44] rounded-lg text-xs text-slate-500">
              No characters saved yet. Paste a screenshot above and click{' '}
              <span className="text-slate-300">Save Unit to Local Cache</span>.
            </div>
          ) : filteredUnits.length === 0 ? (
            <div className="text-center py-6 px-3 border border-dashed border-[#213a44] rounded-lg text-xs text-slate-500">
              No characters match the current filter.
            </div>
          ) : (
            filteredUnits.map((u) => {
              const completeness = getUnitCompleteness(u);
              const statusPresent = hasUnitStatus(u);
              const statsPresent = hasUnitBasicStats(u);

              return (
                <div
                  key={u.name}
                  className="bg-[#0b161a] border border-[#203942] hover:border-[#325764] rounded-lg p-2.5 transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-serif-fe font-bold text-sm text-amber-300">
                          {u.name}
                        </span>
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
                        onClick={() => onEditUnit(u)}
                        title="Load into editor"
                        className="px-2 py-1 text-[11px] bg-[#162d35] hover:bg-[#20404b] text-slate-200 rounded cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveUnit(u.name)}
                        title="Delete unit"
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
