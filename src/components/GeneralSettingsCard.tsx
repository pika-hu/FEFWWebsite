import { useState } from 'react';
import type { ImportMode } from '../types/unit';
import { HelpModal } from './HelpModal';

interface GeneralSettingsCardProps {
  idPrefix: string;
  importMode: ImportMode;
  protagonistName: string;
  autoSaveVerified: boolean;
  strictRosterGuard: boolean;
  allowDuplicates: boolean;
  onChangeImportMode: (mode: ImportMode) => void;
  onChangeProtagonistName: (name: string) => void;
  onToggleAutoSaveVerified: (checked: boolean) => void;
  onToggleStrictRosterGuard: (checked: boolean) => void;
  onToggleAllowDuplicates: (checked: boolean) => void;
}

export function GeneralSettingsCard({
  idPrefix,
  importMode,
  protagonistName,
  autoSaveVerified,
  strictRosterGuard,
  allowDuplicates,
  onChangeImportMode,
  onChangeProtagonistName,
  onToggleAutoSaveVerified,
  onToggleStrictRosterGuard,
  onToggleAllowDuplicates,
}: GeneralSettingsCardProps) {
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const inputId = `${idPrefix}-protagonist-input`;

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl px-4 py-3 flex flex-col gap-2.5 text-xs">
      {/* Extractor Mode Subtitle, Toggle & Help Widget */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[#1e353e]">
        <p className="text-xs text-slate-400">
          {importMode === 'view-status' ? (
            <>
              Single-unit mode: <span className="text-slate-200">View Status</span>,{' '}
              <span className="text-slate-200">Merge Causality</span> &amp;{' '}
              <span className="text-slate-200">Stats</span> (16:9)
            </>
          ) : (
            <>
              Multi-unit mode: <span className="text-slate-200">Unit List</span> (Status &amp;
              Basic Stats tabs, 16:9)
            </>
          )}
        </p>

        <div className="flex items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Import screen mode"
            className="inline-flex items-center rounded-lg bg-[#0b161a] border border-[#243f49] p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={importMode === 'view-status'}
              onClick={() => onChangeImportMode('view-status')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                importMode === 'view-status'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white hover:bg-[#152931]'
              }`}
            >
              Single Unit
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={importMode === 'unit-list'}
              onClick={() => onChangeImportMode('unit-list')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                importMode === 'unit-list'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white hover:bg-[#152931]'
              }`}
            >
              Multi-Unit
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsHelpOpen(true)}
            aria-label="Open help guide"
            title="How to use the Unit Stat Extractor"
            className="w-7 h-7 rounded-full bg-[#0b161a] hover:bg-[#162c34] border border-[#2c515e] hover:border-amber-400/70 text-slate-300 hover:text-amber-300 font-bold text-xs flex items-center justify-center transition cursor-pointer"
          >
            ?
          </button>
        </div>
      </div>

      <HelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

      <div className="flex flex-wrap items-center gap-2.5">
        <label
          htmlFor={inputId}
          className="font-semibold uppercase tracking-wider text-amber-300/90 text-[11px]"
        >
          Protagonist Name:
        </label>
        <input
          id={inputId}
          type="text"
          value={protagonistName}
          onChange={(e) => onChangeProtagonistName(e.target.value)}
          placeholder="e.g. Pikahu"
          className="w-40 bg-[#0a1418] border border-[#274550] focus:border-amber-400 focus:outline-none rounded-lg px-2.5 py-1 text-white font-medium"
        />
        <span className="text-[11px] text-slate-400">
          Allows your custom avatar name across scans &amp; tabs
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-[#1e353e] text-slate-300">
        <label
          className="flex items-center gap-2 cursor-pointer select-none"
          title="Automatically saves verified entries to your local roster cache"
        >
          <input
            type="checkbox"
            checked={autoSaveVerified}
            onChange={(e) => onToggleAutoSaveVerified(e.target.checked)}
            className="accent-emerald-400 rounded"
          />
          <span className="text-emerald-300/90">Auto-save verified</span>
        </label>

        <label
          className="flex items-center gap-2 cursor-pointer select-none"
          title="Rejects garbled OCR names and classes from auto-saving or batch-saving unless they match KNOWN_CHARACTERS (or your Protagonist Name) and KNOWN_CLASSES"
        >
          <input
            type="checkbox"
            checked={strictRosterGuard}
            onChange={(e) => onToggleStrictRosterGuard(e.target.checked)}
            className="accent-sky-400 rounded"
          />
          <span className="text-sky-300/90">Strict known names &amp; classes</span>
        </label>

        <label
          className="flex items-center gap-2 cursor-pointer select-none"
          title="Records a new entry in the cached roster for the same character instead of overwriting, unless an exact identical entry already exists"
        >
          <input
            type="checkbox"
            checked={allowDuplicates}
            onChange={(e) => onToggleAllowDuplicates(e.target.checked)}
            className="accent-amber-400 rounded"
          />
          <span className="text-amber-200/90">Allow duplicate character entries</span>
        </label>
      </div>
    </div>
  );
}
