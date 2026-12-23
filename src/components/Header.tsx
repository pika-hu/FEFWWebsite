import { useEffect, useRef, useState } from 'react';
import type { ImportMode } from '../types/unit';

interface HeaderProps {
  importMode: ImportMode;
  onChangeImportMode: (mode: ImportMode) => void;
  onCopyJson: () => void;
  onExportJson: () => void;
  onClearCache: () => void;
}

export function Header({
  importMode,
  onChangeImportMode,
  onCopyJson,
  onExportJson,
  onClearCache,
}: HeaderProps) {
  const [clearArmed, setClearArmed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClearClick = () => {
    if (!clearArmed) {
      setClearArmed(true);
      timerRef.current = window.setTimeout(() => {
        setClearArmed(false);
        timerRef.current = null;
      }, 3000);
      return;
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setClearArmed(false);
    onClearCache();
  };

  return (
    <header className="bg-[#102026] border-b border-[#243f49] px-4 py-3 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 font-serif-fe font-bold text-lg">
            FW
          </div>
          <div>
            <h1 className="font-serif-fe text-lg sm:text-xl font-bold text-amber-300 tracking-wide">
              Fortune’s Weave — Unit Stat Extractor
            </h1>
            <p className="text-xs text-slate-400">
              {importMode === 'view-status' ? (
                <>
                  Single-unit mode: <span className="text-slate-200">View Status</span> &amp;{' '}
                  <span className="text-slate-200">Merge Causality</span> (16:9)
                </>
              ) : (
                <>
                  Multi-unit mode: <span className="text-slate-200">Unit List</span> (Status &amp;
                  Basic Stats tabs, 16:9)
                </>
              )}
            </p>
          </div>
        </div>

        {/* Workspace Mode Toggle */}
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
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              importMode === 'view-status'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white hover:bg-[#152931]'
            }`}
          >
            View Status / Merge
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={importMode === 'unit-list'}
            onClick={() => onChangeImportMode('unit-list')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              importMode === 'unit-list'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white hover:bg-[#152931]'
            }`}
          >
            Unit List
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCopyJson}
            className="px-3 py-1.5 bg-[#19313a] hover:bg-[#22424e] border border-[#2d5361] text-slate-200 rounded-lg text-xs font-medium transition cursor-pointer"
          >
            Copy JSON
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 rounded-lg text-xs font-medium transition cursor-pointer"
          >
            Download JSON
          </button>
          <button
            type="button"
            onClick={handleClearClick}
            className={`px-3 py-1.5 border rounded-lg text-xs font-medium transition cursor-pointer ${
              clearArmed
                ? 'bg-rose-700 hover:bg-rose-600 border-rose-500 text-white'
                : 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-800/60 text-rose-200'
            }`}
          >
            {clearArmed ? 'Click again to confirm' : 'Clear Cache'}
          </button>
        </div>
      </div>
    </header>
  );
}
