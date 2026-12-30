import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { STAT_KEYS, STAT_LABELS } from '../data/rois';
import {
  getUnitCompleteness,
  hasUnitBasicStats,
  hasUnitStatus,
} from '../services/rosterStore';
import {
  countOccupiedSlots,
  formatSlotTimestamp,
} from '../services/saveSlotStore';
import { MAX_SAVE_SLOTS, type SaveSlot, type SaveSlotMap } from '../types/saveSlot';

type SlotListFilter = 'all' | 'occupied';

interface SavedRostersPageProps {
  isActive: boolean;
  slots: SaveSlotMap;
  activeSlotId: number | null;
  currentCacheCount: number;
  onLoadIntoExtractor: (slotId: number) => void;
  onOpenInViewer: (slotId: number) => void;
  onRenameSlot: (slotId: number, name: string) => void;
  onDeleteSlot: (slotId: number) => void;
  onImportJsonToSlot: (slotId: number, rawText: string, fileName: string) => void;
  onCopySlotJson: (slot: SaveSlot) => void;
  onDownloadSlotJson: (slot: SaveSlot) => void;
  onDownloadSlotCsv: (slot: SaveSlot) => void;
}

const ALL_SLOT_IDS = Array.from({ length: MAX_SAVE_SLOTS }, (_, idx) => idx + 1);

export function SavedRostersPage({
  isActive,
  slots,
  activeSlotId,
  currentCacheCount,
  onLoadIntoExtractor,
  onOpenInViewer,
  onRenameSlot,
  onDeleteSlot,
  onImportJsonToSlot,
  onCopySlotJson,
  onDownloadSlotJson,
  onDownloadSlotCsv,
}: SavedRostersPageProps) {
  const firstOccupiedId = ALL_SLOT_IDS.find((id) => Boolean(slots[id])) ?? 1;
  const [selectedSlotId, setSelectedSlotId] = useState<number>(
    activeSlotId ?? firstOccupiedId,
  );
  const [listFilter, setListFilter] = useState<SlotListFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [loadArmed, setLoadArmed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const deleteTimerRef = useRef<number | null>(null);
  const loadTimerRef = useRef<number | null>(null);

  const selectedSlot = slots[selectedSlotId];
  const occupiedCount = countOccupiedSlots(slots);

  useEffect(() => {
    setRenameDraft(selectedSlot?.name ?? '');
    setDeleteArmed(false);
    setLoadArmed(false);
    setSearchQuery('');
  }, [selectedSlotId, selectedSlot?.name]);

  useEffect(() => {
    if (!isActive) {
      setDeleteArmed(false);
      setLoadArmed(false);
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = null;
      }
      if (loadTimerRef.current !== null) {
        window.clearTimeout(loadTimerRef.current);
        loadTimerRef.current = null;
      }
    }
  }, [isActive]);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
      if (loadTimerRef.current !== null) window.clearTimeout(loadTimerRef.current);
    };
  }, []);

  const visibleSlotIds =
    listFilter === 'occupied'
      ? ALL_SLOT_IDS.filter((id) => Boolean(slots[id]))
      : ALL_SLOT_IDS;

  const sortedEntries = useMemo(() => {
    if (!selectedSlot) return [];
    const q = searchQuery.trim().toLowerCase();
    return Object.entries(selectedSlot.roster)
      .filter(([, u]) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          (u.class ?? '').toLowerCase().includes(q)
        );
      })
      .sort(([keyA, a], [keyB, b]) => {
        const nameCmp = a.name.localeCompare(b.name);
        if (nameCmp !== 0) return nameCmp;
        const lvCmp = (a.lv ?? 0) - (b.lv ?? 0);
        if (lvCmp !== 0) return lvCmp;
        return keyA.localeCompare(keyB, undefined, { numeric: true });
      });
  }, [selectedSlot, searchQuery]);

  const nameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!selectedSlot) return counts;
    for (const u of Object.values(selectedSlot.roster)) {
      const lower = u.name.toLowerCase();
      counts.set(lower, (counts.get(lower) ?? 0) + 1);
    }
    return counts;
  }, [selectedSlot]);

  const handleRenameSubmit = () => {
    if (!selectedSlot) return;
    const trimmed = renameDraft.trim();
    if (!trimmed || trimmed === selectedSlot.name) {
      setRenameDraft(selectedSlot.name);
      return;
    }
    onRenameSlot(selectedSlotId, trimmed);
  };

  const handleDeleteClick = () => {
    if (!selectedSlot) return;
    if (!deleteArmed) {
      setDeleteArmed(true);
      if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = window.setTimeout(() => {
        setDeleteArmed(false);
        deleteTimerRef.current = null;
      }, 3500);
      return;
    }
    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    setDeleteArmed(false);
    onDeleteSlot(selectedSlotId);
  };

  const handleLoadClick = () => {
    if (!selectedSlot) return;
    if (currentCacheCount > 0 && !loadArmed) {
      setLoadArmed(true);
      if (loadTimerRef.current !== null) window.clearTimeout(loadTimerRef.current);
      loadTimerRef.current = window.setTimeout(() => {
        setLoadArmed(false);
        loadTimerRef.current = null;
      }, 3500);
      return;
    }
    if (loadTimerRef.current !== null) {
      window.clearTimeout(loadTimerRef.current);
      loadTimerRef.current = null;
    }
    setLoadArmed(false);
    onLoadIntoExtractor(selectedSlotId);
  };

  const handleTriggerImport = () => {
    fileInputRef.current?.click();
  };

  const handleImportFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJsonToSlot(selectedSlotId, reader.result, file.name);
      }
    };
    reader.readAsText(file);
  };

  return (
    <main className="flex-1 min-h-0 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Hidden JSON File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportFileChange}
        className="hidden"
      />

      {/* Left 4 Columns: 25 Save Slots */}
      <section className="lg:col-span-4 bg-[#102026] border border-[#243f49] rounded-xl p-4 flex flex-col gap-3 min-h-0 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#1e353e] shrink-0">
          <div>
            <h2 className="font-serif-fe text-base font-bold text-amber-300">
              Saved Rosters
            </h2>
            <p className="text-[11px] text-slate-400">
              {occupiedCount} of {MAX_SAVE_SLOTS} local slots used
            </p>
          </div>

          <div className="inline-flex rounded-lg bg-[#0b161a] border border-[#243f49] p-0.5 text-[11px]">
            {(
              [
                { id: 'all', label: `All (${MAX_SAVE_SLOTS})` },
                { id: 'occupied', label: `Saved (${occupiedCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setListFilter(opt.id)}
                className={`px-2 py-0.5 rounded font-medium transition cursor-pointer ${
                  listFilter === opt.id
                    ? 'bg-[#1c3640] text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative flex-1 min-h-[360px]">
          <div className="space-y-1.5 max-h-[420px] lg:max-h-none lg:absolute lg:inset-0 overflow-y-auto pr-1 text-xs">
          {visibleSlotIds.length === 0 ? (
            <div className="text-center py-8 px-3 border border-dashed border-[#213a44] rounded-lg text-slate-500">
              No saved rosters yet. Switch to <span className="text-slate-300">All (25)</span> to
              import a JSON file into a slot, or save one from the Unit Stat Extractor.
            </div>
          ) : (
            visibleSlotIds.map((slotId) => {
              const slot = slots[slotId];
              const isSelected = slotId === selectedSlotId;
              const isActive = slotId === activeSlotId;

              return (
                <button
                  key={slotId}
                  type="button"
                  onClick={() => setSelectedSlotId(slotId)}
                  className={`w-full text-left px-3 py-2 rounded-lg border transition cursor-pointer flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-[#152d36] border-amber-400/80 shadow'
                      : slot
                        ? 'bg-[#0b161a] border-[#203942] hover:border-[#325764]'
                        : 'bg-[#091216]/70 border-[#172a31] hover:border-[#243f49]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-amber-300/90 shrink-0">
                        #{slotId}
                      </span>
                      <span
                        className={`truncate font-medium ${
                          slot ? 'text-slate-100' : 'text-slate-500 italic'
                        }`}
                      >
                        {slot ? slot.name : 'Empty Slot'}
                      </span>
                      {isActive && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/90 border border-sky-500/40 text-sky-300 shrink-0">
                          Active
                        </span>
                      )}
                    </div>
                    {slot && (
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {formatSlotTimestamp(slot.savedAt)}
                      </div>
                    )}
                  </div>

                  {slot && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 shrink-0">
                      {slot.unitCount}
                    </span>
                  )}
                </button>
              );
            })
          )}
          </div>
        </div>
      </section>

      {/* Right 8 Columns: Selected Slot Viewer & Actions */}
      <section className="lg:col-span-8 bg-[#102026] border border-[#243f49] rounded-xl p-4 sm:p-5 flex flex-col gap-4 min-h-0 shadow-lg">
        {!selectedSlot ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4 border border-dashed border-[#243f49] rounded-xl gap-3">
            <span className="font-mono text-xs px-2.5 py-1 rounded bg-[#0c181d] border border-[#243f49] text-amber-300">
              Slot {selectedSlotId} — Empty
            </span>
            <p className="text-sm text-slate-300 max-w-md">
              Nothing is saved in Slot {selectedSlotId} yet. You can save your active roster from
              the <span className="text-amber-300">Unit Stat Extractor</span> or import a JSON
              roster file directly into this slot.
            </p>
            <button
              type="button"
              onClick={handleTriggerImport}
              className="mt-1 px-4 py-2 bg-sky-700 hover:bg-sky-600 text-white font-semibold rounded-lg text-xs transition shadow cursor-pointer"
            >
              Import JSON into Slot {selectedSlotId}
            </button>
          </div>
        ) : (
          <>
            {/* Slot Header & Rename */}
            <div className="flex flex-col gap-3 pb-3 border-b border-[#1e353e] shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                  <span className="font-mono text-xs px-2 py-1 rounded bg-[#0c181d] border border-[#2c515e] text-amber-300 font-semibold shrink-0">
                    Slot {selectedSlot.slotId}
                  </span>
                  <input
                    type="text"
                    aria-label="Slot name"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={handleRenameSubmit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                    maxLength={60}
                    className="flex-1 min-w-[180px] bg-[#0a1418] border border-[#243f49] focus:border-amber-400 focus:outline-none rounded-lg px-2.5 py-1 text-sm font-serif-fe font-bold text-amber-200"
                  />
                  {renameDraft.trim() && renameDraft.trim() !== selectedSlot.name && (
                    <button
                      type="button"
                      onClick={handleRenameSubmit}
                      className="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition cursor-pointer"
                    >
                      Rename
                    </button>
                  )}
                </div>

                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                  <span>
                    <strong className="text-amber-300">{selectedSlot.unitCount}</strong>{' '}
                    {selectedSlot.unitCount === 1 ? 'unit' : 'units'}
                  </span>
                  <span>•</span>
                  <span>Saved {formatSlotTimestamp(selectedSlot.savedAt)}</span>
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLoadClick}
                    title={
                      loadArmed
                        ? `Click again to replace ${currentCacheCount} currently cached unit(s)`
                        : undefined
                    }
                    className={`inline-grid place-items-center px-3 py-1.5 rounded-md text-xs font-semibold border whitespace-nowrap transition cursor-pointer ${
                      loadArmed
                        ? 'bg-amber-500 hover:bg-amber-400 border-amber-300 text-slate-950'
                        : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500/60 text-white'
                    }`}
                  >
                    <span
                      aria-hidden={loadArmed}
                      className={`col-start-1 row-start-1 ${loadArmed ? 'invisible' : ''}`}
                    >
                      Load into Extractor
                    </span>
                    <span
                      aria-hidden={!loadArmed}
                      className={`col-start-1 row-start-1 ${loadArmed ? '' : 'invisible'}`}
                    >
                      Confirm Replace?
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInViewer(selectedSlot.slotId)}
                    className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md text-xs font-semibold whitespace-nowrap transition cursor-pointer"
                  >
                    View Table
                  </button>
                  <button
                    type="button"
                    onClick={handleTriggerImport}
                    title={`Import a roster JSON file into Slot ${selectedSlot.slotId}`}
                    className="px-3 py-1.5 bg-sky-700/80 hover:bg-sky-600 border border-sky-500/50 text-white rounded-md text-xs font-medium whitespace-nowrap transition cursor-pointer"
                  >
                    Import JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopySlotJson(selectedSlot)}
                    className="px-2.5 py-1.5 bg-[#19313a] hover:bg-[#22424e] border border-[#2d5361] text-slate-200 rounded-md text-xs font-medium transition cursor-pointer"
                  >
                    Copy JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => onDownloadSlotJson(selectedSlot)}
                    className="px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 rounded-md text-xs font-medium whitespace-nowrap transition cursor-pointer"
                  >
                    Download JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => onDownloadSlotCsv(selectedSlot)}
                    className="px-2.5 py-1.5 bg-teal-600/25 hover:bg-teal-600/40 border border-teal-400/50 text-teal-200 rounded-md text-xs font-medium whitespace-nowrap transition cursor-pointer"
                  >
                    Download CSV
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleDeleteClick}
                  title={deleteArmed ? 'Click again to permanently delete this slot' : undefined}
                  className={`inline-grid place-items-center px-2.5 py-1.5 border rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                    deleteArmed
                      ? 'bg-rose-700 hover:bg-rose-600 border-rose-500 text-white'
                      : 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-800/60 text-rose-200'
                  }`}
                >
                  <span
                    aria-hidden={deleteArmed}
                    className={`col-start-1 row-start-1 ${deleteArmed ? 'invisible' : ''}`}
                  >
                    Delete Slot
                  </span>
                  <span
                    aria-hidden={!deleteArmed}
                    className={`col-start-1 row-start-1 ${deleteArmed ? '' : 'invisible'}`}
                  >
                    Confirm Delete?
                  </span>
                </button>
              </div>
            </div>

            {/* Search Filter */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter units by name or class..."
                className="w-full sm:w-64 bg-[#0a1418] border border-[#243f49] focus:border-amber-400 focus:outline-none rounded-lg px-3 py-1.5 text-slate-200"
              />
              <span className="text-[11px] text-slate-400">
                Showing {sortedEntries.length} of {selectedSlot.unitCount} unit(s)
              </span>
            </div>

            {/* Units Grid */}
            {sortedEntries.length === 0 ? (
              <div className="text-center py-8 px-4 border border-dashed border-[#213a44] rounded-lg text-xs text-slate-500">
                No units match “{searchQuery}”.
              </div>
            ) : (
              <div className="relative flex-1 min-h-[360px]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 content-start max-h-[60vh] lg:max-h-none lg:absolute lg:inset-0 overflow-y-auto pr-1">
                {sortedEntries.map(([entryKey, u]) => {
                  const completeness = getUnitCompleteness(u);
                  const statusPresent = hasUnitStatus(u);
                  const statsPresent = hasUnitBasicStats(u);
                  const hasDuplicates = (nameCounts.get(u.name.toLowerCase()) ?? 0) > 1;
                  const dupSuffixMatch = entryKey.match(/#\d+$/);
                  const dupTag = hasDuplicates
                    ? dupSuffixMatch
                      ? dupSuffixMatch[0]
                      : '#1'
                    : null;

                  return (
                    <div
                      key={entryKey}
                      className="bg-[#0b161a] border border-[#203942] rounded-lg p-3"
                    >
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
                          Basic Stats pending
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
