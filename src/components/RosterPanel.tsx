import { STAT_KEYS, STAT_LABELS } from '../data/rois';
import type { RosterCache, SavedUnit } from '../types/unit';

interface RosterPanelProps {
  roster: RosterCache;
  onEditUnit: (unit: SavedUnit) => void;
  onRemoveUnit: (name: string) => void;
}

export function RosterPanel({ roster, onEditUnit, onRemoveUnit }: RosterPanelProps) {
  const units = Object.values(roster).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-4 flex-1 flex flex-col min-h-0">
      <div className="flex items-center justify-between mb-3 shrink-0">
        <h2 className="font-serif-fe text-sm font-bold text-slate-200">
          Cached Roster (<span className="text-amber-300">{units.length}</span>)
        </h2>
        <span className="text-[11px] text-slate-400 font-mono">localStorage</span>
      </div>

      <div className={`relative flex-1 ${units.length > 0 ? 'min-h-[340px]' : ''}`}>
        <div className="space-y-2 max-h-[420px] lg:max-h-none lg:absolute lg:inset-0 overflow-y-auto pr-1">
          {units.length === 0 ? (
          <div className="text-center py-6 px-3 border border-dashed border-[#213a44] rounded-lg text-xs text-slate-500">
            No characters saved yet. Paste a screenshot above and click{' '}
            <span className="text-slate-300">Save Unit to Local Cache</span>.
          </div>
        ) : (
          units.map((u) => (
            <div
              key={u.name}
              className="bg-[#0b161a] border border-[#203942] hover:border-[#325764] rounded-lg p-2.5 transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-serif-fe font-bold text-sm text-amber-300">
                      {u.name}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#162b33] text-slate-300">
                      {u.class}
                    </span>
                    <span className="text-[11px] text-slate-400">Lv.{u.lv}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5">
                    <span className="text-emerald-300">HP {u.hp}</span>
                    <span className="text-sky-300">Mov {u.mov}</span>
                    <span className={u.ratingVerified ? 'text-amber-300' : 'text-amber-500'}>
                      Rating {u.rating} {u.ratingVerified ? '✓' : '⚠'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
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

              <div className="grid grid-cols-4 gap-1 mt-2 pt-2 border-t border-[#182c33] text-[11px] font-mono text-slate-300">
                {STAT_KEYS.map((statKey) => (
                  <div key={statKey}>
                    {STAT_LABELS[statKey]}:
                    <span className="text-white font-semibold">{u.stats[statKey]}</span>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
        </div>
      </div>
    </div>
  );
}
