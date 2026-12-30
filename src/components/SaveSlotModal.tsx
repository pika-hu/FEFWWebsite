import { useEffect, useRef, useState } from 'react';
import {
  countOccupiedSlots,
  formatSlotTimestamp,
} from '../services/saveSlotStore';
import { MAX_SAVE_SLOTS, type SaveSlotMap } from '../types/saveSlot';

export type SaveSlotModalMode = 'save' | 'load' | null;

interface SaveSlotModalProps {
  mode: SaveSlotModalMode;
  slots: SaveSlotMap;
  activeSlotId: number | null;
  currentUnitCount: number;
  onSaveToSlot: (slotId: number, name: string) => void;
  onLoadFromSlot: (slotId: number) => void;
  onClose: () => void;
}

const ALL_SLOT_IDS = Array.from({ length: MAX_SAVE_SLOTS }, (_, idx) => idx + 1);

function defaultSlotLabel(): string {
  const now = new Date();
  const datePart = now.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  return `Roster — ${datePart}`;
}

export function SaveSlotModal({
  mode,
  slots,
  activeSlotId,
  currentUnitCount,
  onSaveToSlot,
  onLoadFromSlot,
  onClose,
}: SaveSlotModalProps) {
  const [slotNameInput, setSlotNameInput] = useState('');
  const [armedSlotId, setArmedSlotId] = useState<number | null>(null);
  const [onlyOccupied, setOnlyOccupied] = useState(false);
  const armTimerRef = useRef<number | null>(null);

  const clearArmTimer = () => {
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current);
      armTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!mode) return;
    setArmedSlotId(null);
    clearArmTimer();
    setOnlyOccupied(false);
    if (mode === 'save') {
      const activeExisting = activeSlotId ? slots[activeSlotId] : undefined;
      setSlotNameInput(activeExisting?.name || defaultSlotLabel());
    }
  }, [mode, activeSlotId, slots]);

  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearArmTimer();
    };
  }, [mode, onClose]);

  if (!mode) return null;

  const isSave = mode === 'save';
  const occupiedCount = countOccupiedSlots(slots);

  const armSlot = (slotId: number) => {
    clearArmTimer();
    setArmedSlotId(slotId);
    armTimerRef.current = window.setTimeout(() => {
      setArmedSlotId(null);
      armTimerRef.current = null;
    }, 4000);
  };

  const handleSaveSlotClick = (slotId: number) => {
    if (currentUnitCount === 0) return;
    const existing = slots[slotId];
    if (existing && armedSlotId !== slotId) {
      armSlot(slotId);
      return;
    }
    clearArmTimer();
    setArmedSlotId(null);
    const chosenName = slotNameInput.trim() || existing?.name || `Slot ${slotId}`;
    onSaveToSlot(slotId, chosenName);
    onClose();
  };

  const handleLoadSlotClick = (slotId: number) => {
    const existing = slots[slotId];
    if (!existing) return;
    if (currentUnitCount > 0 && armedSlotId !== slotId) {
      armSlot(slotId);
      return;
    }
    clearArmTimer();
    setArmedSlotId(null);
    onLoadFromSlot(slotId);
    onClose();
  };

  const visibleSlotIds =
    !isSave && onlyOccupied ? ALL_SLOT_IDS.filter((id) => Boolean(slots[id])) : ALL_SLOT_IDS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-slot-modal-title"
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] bg-[#102026] border border-[#2c4e5b] rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 bg-[#0c181d] border-b border-[#243f49]">
          <div>
            <h2
              id="save-slot-modal-title"
              className="font-serif-fe text-lg font-bold text-amber-300 tracking-wide"
            >
              {isSave ? 'Save Cached Roster to Slot' : 'Load Saved Roster'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isSave
                ? `Choose one of ${MAX_SAVE_SLOTS} local save slots (${occupiedCount}/${MAX_SAVE_SLOTS} used). Current cache: ${currentUnitCount} unit(s).`
                : `Select a saved slot to load into your active Cached Roster (${occupiedCount}/${MAX_SAVE_SLOTS} occupied).`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save slot dialog"
            className="w-7 h-7 rounded-lg bg-[#162b33] hover:bg-[#1f3c47] border border-[#2a4a56] text-slate-300 hover:text-white flex items-center justify-center text-sm font-bold transition cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Controls Bar */}
        <div className="px-5 py-3 bg-[#0d1a1f] border-b border-[#1e353e] flex flex-wrap items-center justify-between gap-3 text-xs">
          {isSave ? (
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <label
                htmlFor="save-slot-name-input"
                className="font-semibold uppercase tracking-wider text-amber-300/90 text-[11px] shrink-0"
              >
                Slot Name:
              </label>
              <input
                id="save-slot-name-input"
                type="text"
                value={slotNameInput}
                onChange={(e) => setSlotNameInput(e.target.value)}
                placeholder="e.g. Chapter 14 — Main Run"
                maxLength={60}
                className="flex-1 min-w-[200px] bg-[#081014] border border-[#274550] focus:border-amber-400 focus:outline-none rounded-lg px-2.5 py-1.5 text-white font-medium"
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyOccupied}
                  onChange={(e) => setOnlyOccupied(e.target.checked)}
                  className="accent-amber-400 rounded"
                />
                Show occupied slots only ({occupiedCount})
              </label>
              {currentUnitCount > 0 && (
                <span className="text-[11px] text-amber-300/90">
                  Loading replaces your {currentUnitCount} currently cached unit(s)
                </span>
              )}
            </div>
          )}
        </div>

        {isSave && currentUnitCount === 0 && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-950/40 text-xs text-amber-200">
            Your Cached Roster is currently empty. Extract or add at least one unit before saving
            to a slot.
          </div>
        )}

        {/* 25 Slots List */}
        <div className="overflow-y-auto px-5 py-3 space-y-2 text-xs">
          {visibleSlotIds.length === 0 ? (
            <div className="text-center py-8 px-4 border border-dashed border-[#213a44] rounded-lg text-slate-400">
              No rosters saved yet. Use <span className="text-slate-200">Save Roster</span> to store
              your current cache in one of the {MAX_SAVE_SLOTS} slots.
            </div>
          ) : (
            visibleSlotIds.map((slotId) => {
              const slot = slots[slotId];
              const isArmed = armedSlotId === slotId;
              const isActive = activeSlotId === slotId;

              return (
                <div
                  key={slotId}
                  className={`flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition ${
                    slot
                      ? isArmed
                        ? 'bg-amber-950/35 border-amber-400/70'
                        : 'bg-[#0b161a] border-[#203942] hover:border-[#325764]'
                      : 'bg-[#091216]/70 border-[#182c33]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className={`w-14 text-center py-0.5 rounded font-mono text-[11px] font-semibold shrink-0 border ${
                        slot
                          ? 'bg-[#162b33] border-[#2c515e] text-amber-300'
                          : 'bg-[#0f1d23] border-[#1d343d] text-slate-500'
                      }`}
                    >
                      Slot {slotId}
                    </span>

                    {slot ? (
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-100 truncate">{slot.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-300">
                            {slot.unitCount} {slot.unitCount === 1 ? 'unit' : 'units'}
                          </span>
                          {isActive && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-500/40 text-sky-300">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Saved {formatSlotTimestamp(slot.savedAt)}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-500 italic">Empty Slot</span>
                    )}
                  </div>

                  <div className="shrink-0">
                    {isSave ? (
                      <button
                        type="button"
                        disabled={currentUnitCount === 0}
                        onClick={() => handleSaveSlotClick(slotId)}
                        title={
                          slot && isArmed
                            ? `Click again to overwrite "${slot.name}"`
                            : undefined
                        }
                        className={`inline-grid place-items-center px-3 py-1.5 rounded-md text-[11px] font-semibold border whitespace-nowrap transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                          !slot
                            ? 'bg-emerald-600/90 hover:bg-emerald-500 border-emerald-500/60 text-white'
                            : isArmed
                              ? 'bg-amber-500 hover:bg-amber-400 border-amber-300 text-slate-950'
                              : 'bg-[#19313a] hover:bg-[#22424e] border-[#2d5361] text-amber-200'
                        }`}
                      >
                        {!slot ? (
                          <span>Save Here</span>
                        ) : (
                          <>
                            <span
                              aria-hidden={isArmed}
                              className={`col-start-1 row-start-1 ${isArmed ? 'invisible' : ''}`}
                            >
                              Overwrite
                            </span>
                            <span
                              aria-hidden={!isArmed}
                              className={`col-start-1 row-start-1 ${isArmed ? '' : 'invisible'}`}
                            >
                              Confirm?
                            </span>
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!slot}
                        onClick={() => handleLoadSlotClick(slotId)}
                        title={
                          slot && isArmed
                            ? `Click again to replace ${currentUnitCount} currently cached unit(s)`
                            : undefined
                        }
                        className={`inline-grid place-items-center px-3 py-1.5 rounded-md text-[11px] font-semibold border whitespace-nowrap transition cursor-pointer disabled:opacity-30 disabled:pointer-events-none ${
                          !slot
                            ? 'bg-[#112128] border-[#1d343d] text-slate-500'
                            : isArmed
                              ? 'bg-amber-500 hover:bg-amber-400 border-amber-300 text-slate-950'
                              : 'bg-sky-700 hover:bg-sky-600 border-sky-500/60 text-white'
                        }`}
                      >
                        {!slot ? (
                          <span>Empty</span>
                        ) : (
                          <>
                            <span
                              aria-hidden={isArmed}
                              className={`col-start-1 row-start-1 ${isArmed ? 'invisible' : ''}`}
                            >
                              Load Roster
                            </span>
                            <span
                              aria-hidden={!isArmed}
                              className={`col-start-1 row-start-1 ${isArmed ? '' : 'invisible'}`}
                            >
                              Confirm?
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#0c181d] border-t border-[#243f49] flex items-center justify-between text-[11px] text-slate-400">
          <span>Stored locally in browser localStorage</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-[#182f37] hover:bg-[#22414c] border border-[#2c515e] text-slate-200 font-medium text-xs transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
