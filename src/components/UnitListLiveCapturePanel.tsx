import type { RefObject } from 'react';
import type { DetectedUnitListTab } from '../data/unitListLayout';

export interface LiveScrollSessionStats {
  statusCaptured: number;
  basicCaptured: number;
  overlapsSkipped: number;
  portraitHits: number;
}

interface UnitListLiveCapturePanelProps {
  isLive: boolean;
  liveStatusLabel: string;
  detectedTab: DetectedUnitListTab;
  autoScrollRecord: boolean;
  autoMerge: boolean;
  strictRosterGuard: boolean;
  sessionStats: LiveScrollSessionStats;
  videoRef: RefObject<HTMLVideoElement | null>;
  onStartCapture: () => void;
  onCapturePageNow: () => void;
  onResetSession: () => void;
  onStopCapture: () => void;
  onToggleAutoScrollRecord: (checked: boolean) => void;
  onToggleAutoMerge: (checked: boolean) => void;
  onToggleStrictRosterGuard: (checked: boolean) => void;
}

export function UnitListLiveCapturePanel({
  isLive,
  liveStatusLabel,
  detectedTab,
  autoScrollRecord,
  autoMerge,
  strictRosterGuard,
  sessionStats,
  videoRef,
  onStartCapture,
  onCapturePageNow,
  onResetSession,
  onStopCapture,
  onToggleAutoScrollRecord,
  onToggleAutoMerge,
  onToggleStrictRosterGuard,
}: UnitListLiveCapturePanelProps) {
  const tabBadge =
    detectedTab === 'status'
      ? { text: 'Status Tab', cls: 'bg-sky-950/80 border-sky-500/50 text-sky-300' }
      : detectedTab === 'basic'
        ? { text: 'Basic Stats Tab', cls: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300' }
        : detectedTab === 'skills'
          ? { text: 'Skills (ignored)', cls: 'bg-slate-800 border-slate-600 text-slate-400' }
          : detectedTab === 'combat'
            ? { text: 'Combat Stats (ignored)', cls: 'bg-slate-800 border-slate-600 text-slate-400' }
            : null;

  const hasSessionActivity =
    isLive || sessionStats.statusCaptured > 0 || sessionStats.basicCaptured > 0;

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-3 sm:p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isLive ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
            }`}
          />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Live Scroll Capture (Web Worker)
          </span>
          <span className="text-[11px] text-slate-400">{liveStatusLabel}</span>
          {isLive && tabBadge && (
            <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${tabBadge.cls}`}>
              {tabBadge.text}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isLive}
            onClick={onStartCapture}
            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-semibold rounded-lg transition shadow cursor-pointer"
          >
            Start Screen Share
          </button>
          <button
            type="button"
            disabled={!isLive}
            onClick={onCapturePageNow}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-semibold rounded-lg transition cursor-pointer"
          >
            Capture Page Now
          </button>
          {hasSessionActivity && (
            <button
              type="button"
              onClick={onResetSession}
              title="Clears remembered scrolled portraits so already-seen rows can be re-recorded"
              className="px-2.5 py-1.5 bg-[#19313a] hover:bg-[#22424e] border border-[#2d5361] text-slate-200 text-xs font-medium rounded-lg transition cursor-pointer"
            >
              Reset Session
            </button>
          )}
          <button
            type="button"
            disabled={!isLive}
            onClick={onStopCapture}
            className="px-3 py-1.5 bg-rose-950/70 hover:bg-rose-900 disabled:opacity-40 disabled:pointer-events-none border border-rose-700/60 text-rose-200 text-xs font-semibold rounded-lg transition cursor-pointer"
          >
            Stop
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1e353e] text-xs text-slate-300">
        <div className="flex flex-wrap items-center gap-4">
          <label
            className="flex items-center gap-2 cursor-pointer select-none"
            title="Waits for scrolling to settle, skips already-recorded overlapping rows, and scans newly visible units in a background Web Worker"
          >
            <input
              type="checkbox"
              checked={autoScrollRecord}
              onChange={(e) => onToggleAutoScrollRecord(e.target.checked)}
              className="accent-amber-400 rounded"
            />
            <span>Auto-record while scrolling</span>
          </label>
          <label
            className="flex items-center gap-2 cursor-pointer select-none"
            title="Automatically merges verified rows into your local roster cache as you scroll"
          >
            <input
              type="checkbox"
              checked={autoMerge}
              onChange={(e) => onToggleAutoMerge(e.target.checked)}
              className="accent-emerald-400 rounded"
            />
            <span className="text-emerald-300/90">Auto-merge verified</span>
          </label>
          <label
            className="flex items-center gap-2 cursor-pointer select-none"
            title="Rejects garbled OCR names (like 'EE' or 'mn niom') from auto-merging unless they match a known Fortune's Weave character or your Protagonist Name"
          >
            <input
              type="checkbox"
              checked={strictRosterGuard}
              onChange={(e) => onToggleStrictRosterGuard(e.target.checked)}
              className="accent-sky-400 rounded"
            />
            <span className="text-sky-300/90">Strict known-roster names</span>
          </label>
        </div>

        <span className="text-[11px] text-slate-400">
          Scroll <span className="text-slate-200">Status</span> → press{' '}
          <span className="text-slate-200">R</span> → scroll{' '}
          <span className="text-slate-200">Basic Stats</span> (reuses session portraits for ~50 ms
          pages)
        </span>
      </div>

      {hasSessionActivity && (
        <div className="bg-[#0c181d] border border-[#1e353e] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <span className="text-slate-400 uppercase tracking-wider font-sans font-semibold text-[10px]">
            Live Session
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sky-300">Status: {sessionStats.statusCaptured}</span>
            <span className="text-emerald-300">Basic Stats: {sessionStats.basicCaptured}</span>
            <span className="text-amber-300">0-OCR portrait hits: {sessionStats.portraitHits}</span>
            <span className="text-slate-400">Overlaps skipped: {sessionStats.overlapsSkipped}</span>
          </div>
        </div>
      )}

      <video ref={videoRef} autoPlay playsInline muted className="hidden" />
    </div>
  );
}
