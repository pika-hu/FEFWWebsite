import type { MouseEvent, RefObject } from 'react';
import { formatViewportLabel } from '../services/viewport';
import type {
  CalibrationSettings,
  SingleUnitLayout,
  SingleUnitLayoutMode,
  ViewportRect,
} from '../types/unit';

interface PreviewCanvasCardProps {
  previewCanvasRef: RefObject<HTMLCanvasElement | null>;
  hasImage: boolean;
  resolutionText: string;
  viewport: ViewportRect;
  vpClickStep: 0 | 1 | 2;
  layoutMode: SingleUnitLayoutMode;
  detectedLayout: SingleUnitLayout;
  activeLayout: SingleUnitLayout;
  showBoxes: boolean;
  autoScan: boolean;
  isScanning: boolean;
  calibration: CalibrationSettings;
  onAutoDetectVp: () => void;
  onStartManualVp: () => void;
  onCancelManualVp: () => void;
  onResetVp: () => void;
  onChangeLayoutMode: (mode: SingleUnitLayoutMode) => void;
  onCanvasClick: (nx: number, ny: number) => void;
  onToggleShowBoxes: (checked: boolean) => void;
  onToggleAutoScan: (checked: boolean) => void;
  onRescan: () => void;
  onChangeCalibration: (next: CalibrationSettings) => void;
  onResetCalibration: () => void;
}

export function PreviewCanvasCard({
  previewCanvasRef,
  hasImage,
  resolutionText,
  viewport,
  vpClickStep,
  layoutMode,
  detectedLayout,
  activeLayout,
  showBoxes,
  autoScan,
  isScanning,
  calibration,
  onAutoDetectVp,
  onStartManualVp,
  onCancelManualVp,
  onResetVp,
  onChangeLayoutMode,
  onCanvasClick,
  onToggleShowBoxes,
  onToggleAutoScan,
  onRescan,
  onChangeCalibration,
  onResetCalibration,
}: PreviewCanvasCardProps) {
  const layoutLabel = (layout: SingleUnitLayout) =>
    layout === 'stats' ? 'Stats' : 'View Status / Merge';
  const handleCanvasClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (vpClickStep === 0 || !hasImage) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onCanvasClick(nx, ny);
  };

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-3 sm:p-4 flex flex-col gap-3 shadow-lg">
      {/* Viewport Calibration Toolbar */}
      <div className="bg-[#0c181d] border border-[#1e353e] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-amber-300 uppercase tracking-wider text-[11px]">
            Viewport:
          </span>
          <span className="px-2 py-0.5 rounded bg-[#152830] border border-[#274550] text-slate-300 font-mono text-[11px]">
            {formatViewportLabel(viewport)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAutoDetectVp}
            className="px-2.5 py-1 bg-sky-700 hover:bg-sky-600 text-white rounded font-medium transition cursor-pointer"
          >
            Auto-Detect Bars
          </button>
          <button
            type="button"
            onClick={onStartManualVp}
            className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded font-semibold transition cursor-pointer"
          >
            2-Click Set Viewport
          </button>
          <button
            type="button"
            onClick={onResetVp}
            className="px-2.5 py-1 bg-[#182f37] hover:bg-[#22414c] text-slate-200 rounded border border-[#2c515e] transition cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Instruction Banner for 2-Click Manual Calibration */}
      {vpClickStep > 0 && (
        <div className="bg-amber-950/70 border border-amber-500/70 text-amber-200 text-xs px-3 py-2 rounded-lg flex items-center justify-between">
          <span>
            {vpClickStep === 1 ? (
              <>
                Step 1/2: Click the <strong>TOP-LEFT</strong> corner of the active game screen.
              </>
            ) : (
              <>
                Step 2/2: Click the <strong>BOTTOM-RIGHT</strong> corner of the active game screen.
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onCancelManualVp}
            className="underline hover:text-white ml-4 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-300/90">
            Screen Layout
          </span>
          <div className="inline-flex rounded-lg bg-[#0b161a] border border-[#243f49] p-0.5 text-[11px]">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'view-status', label: 'View Status / Merge' },
                { id: 'stats', label: 'Stats' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeLayoutMode(opt.id)}
                className={`px-2 py-0.5 rounded font-medium transition cursor-pointer ${
                  layoutMode === opt.id
                    ? 'bg-sky-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {hasImage && (
            <span className="text-[11px] px-2 py-0.5 rounded bg-[#182e36] text-slate-300">
              {layoutMode === 'auto'
                ? `Detected: ${layoutLabel(detectedLayout)}`
                : `Manual: ${layoutLabel(activeLayout)}`}
            </span>
          )}
          <span className="text-[11px] px-2 py-0.5 rounded bg-[#182e36] text-slate-400">
            {resolutionText}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showBoxes}
              onChange={(e) => onToggleShowBoxes(e.target.checked)}
              className="accent-amber-400 rounded"
            />
            Show Boxes
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoScan}
              onChange={(e) => onToggleAutoScan(e.target.checked)}
              className="accent-amber-400 rounded"
            />
            Auto-Scan on Load
          </label>
          <button
            type="button"
            disabled={!hasImage || isScanning}
            onClick={onRescan}
            className="px-4 py-1.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-semibold rounded-lg text-xs transition shadow cursor-pointer"
          >
            Re-Scan Image
          </button>
        </div>
      </div>

      {/* Responsive Canvas Wrapper */}
      <div className="relative w-full bg-[#070d10] rounded-lg overflow-hidden border border-[#1d343d] flex items-center justify-center min-h-[240px]">
        <canvas
          ref={previewCanvasRef}
          onClick={handleCanvasClick}
          className={`w-full h-auto block ${vpClickStep > 0 ? 'cursor-crosshair' : ''}`}
        />
        {!hasImage && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 pointer-events-none p-4 text-center">
            <span className="text-sm">Waiting for a 16:9 Fortune’s Weave screenshot...</span>
            <span className="text-xs mt-1 text-slate-600">
              Auto-detects View Status, Merge Causality, and full-screen Stats layouts (including
              yellow ▲ boosts)
            </span>
          </div>
        )}
      </div>

      {/* Fine-Tune Nudge Controls (in case capture card has slight overscan) */}
      <details className="text-xs text-slate-400 bg-[#0c181d] border border-[#1e353e] rounded-lg px-3 py-2">
        <summary className="cursor-pointer font-medium text-slate-300 select-none">
          Optional: Global Offset Calibration (for capture cards with borders/overscan)
        </summary>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 pb-1">
          <div>
            <label className="block text-[11px] mb-1">
              X Offset (%):{' '}
              <span className="text-amber-300">{(calibration.offsetX * 100).toFixed(1)}</span>
            </label>
            <input
              type="range"
              min={-0.04}
              max={0.04}
              step={0.001}
              value={calibration.offsetX}
              onChange={(e) =>
                onChangeCalibration({ ...calibration, offsetX: parseFloat(e.target.value) })
              }
              className="w-full accent-amber-400"
            />
          </div>
          <div>
            <label className="block text-[11px] mb-1">
              Y Offset (%):{' '}
              <span className="text-amber-300">{(calibration.offsetY * 100).toFixed(1)}</span>
            </label>
            <input
              type="range"
              min={-0.04}
              max={0.04}
              step={0.001}
              value={calibration.offsetY}
              onChange={(e) =>
                onChangeCalibration({ ...calibration, offsetY: parseFloat(e.target.value) })
              }
              className="w-full accent-amber-400"
            />
          </div>
          <div>
            <label className="block text-[11px] mb-1">
              Luminance Cutoff: <span className="text-amber-300">{calibration.threshold}</span>
            </label>
            <input
              type="range"
              min={95}
              max={205}
              step={1}
              value={calibration.threshold}
              onChange={(e) =>
                onChangeCalibration({
                  ...calibration,
                  threshold: parseInt(e.target.value, 10) || 148,
                })
              }
              className="w-full accent-amber-400"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={onResetCalibration}
              className="w-full py-1 px-2 bg-[#182f37] hover:bg-[#22414c] text-slate-200 rounded border border-[#2c515e] cursor-pointer"
            >
              Reset Offsets
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
