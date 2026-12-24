import type { DebugCropItem } from '../services/imagePrep';

interface DebugCropStripProps {
  crops: DebugCropItem[];
}

export function DebugCropStrip({ crops }: DebugCropStripProps) {
  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-3 sm:p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Preprocessed OCR Crops (3x Upscaled &amp; Binarized)
        </span>
        <span className="text-[11px] text-slate-400">Verify crisp black glyphs on white</span>
      </div>

      <div className="flex flex-wrap gap-2.5 min-h-[58px] items-center">
        {crops.length === 0 ? (
          <span className="text-xs text-slate-500 italic">
            Cropped ROIs will appear here once an image is loaded.
          </span>
        ) : (
          crops.map((crop) => (
            <div
              key={crop.key}
              className={`flex flex-col items-center bg-[#0b161a] px-2 py-1 rounded border ${
                crop.isBoosted ? 'border-amber-500/60' : 'border-[#1d353e]'
              }`}
            >
              <span
                className="text-[10px] font-medium mb-1 flex items-center gap-1"
                style={{ color: crop.color }}
              >
                {crop.label}
                {crop.isBoosted && (
                  <span className="text-amber-300 font-bold" title="Boosted stat detected">
                    ▲
                  </span>
                )}
              </span>
              <img
                src={crop.dataUrl}
                alt={`${crop.label} OCR crop`}
                className="h-9 w-auto rounded border border-[#2c4e5b] bg-white"
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
