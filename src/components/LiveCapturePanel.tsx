import type { RefObject } from 'react';

interface LiveCapturePanelProps {
  isLive: boolean;
  autoWatch: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  onStartCapture: () => void;
  onCaptureFrame: () => void;
  onStopCapture: () => void;
  onToggleAutoWatch: (checked: boolean) => void;
}

export function LiveCapturePanel({
  isLive,
  autoWatch,
  videoRef,
  onStartCapture,
  onCaptureFrame,
  onStopCapture,
  onToggleAutoWatch,
}: LiveCapturePanelProps) {
  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-3 sm:p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isLive ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
            }`}
          />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Live Screen Capture
          </span>
          <span className="text-[11px] text-slate-400">
            {isLive ? 'Live' : 'Disconnected'}
          </span>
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
            onClick={onCaptureFrame}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-semibold rounded-lg transition cursor-pointer"
          >
            Capture Frame Now
          </button>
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

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#1e353e] text-xs text-slate-300">
        <label
          className="flex items-center gap-2 cursor-pointer select-none"
          title="Automatically detects when the displayed character changes and runs OCR"
        >
          <input
            type="checkbox"
            checked={autoWatch}
            onChange={(e) => onToggleAutoWatch(e.target.checked)}
            className="accent-amber-400 rounded"
          />
          <span>Auto-capture</span>
        </label>
        <span className="text-[11px] text-slate-400">
          Tip: In OBS, right-click your Capture Card source →{' '}
          <span className="text-slate-200">Windowed Projector (Source)</span>
        </span>
      </div>

      {/* Hidden video element that receives the getDisplayMedia stream */}
      <video ref={videoRef} autoPlay playsInline muted className="hidden" />
    </div>
  );
}
