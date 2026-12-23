import { UNIT_LIST_ROW_COUNT } from '../data/unitListLayout';
import type { UnitListDebugCropItem } from '../services/unitListPrep';

interface UnitListRowCropStripProps {
  selectedRow: number;
  crops: UnitListDebugCropItem[];
  onSelectRow: (rowIndex: number) => void;
}

export function UnitListRowCropStrip({
  selectedRow,
  crops,
  onSelectRow,
}: UnitListRowCropStripProps) {
  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Row {selectedRow + 1} Preprocessed Crops
          </span>
          <span className="text-[11px] text-slate-400">
            (Click a row on canvas or in the staging table)
          </span>
        </div>
        <div className="flex items-center gap-1">
          {Array.from({ length: UNIT_LIST_ROW_COUNT }, (_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectRow(idx)}
              className={`w-6 h-6 rounded text-[11px] font-mono transition cursor-pointer ${
                selectedRow === idx
                  ? 'bg-sky-600 text-white font-bold'
                  : 'bg-[#0b161a] border border-[#203942] text-slate-400 hover:text-white'
              }`}
            >
              {idx + 1}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 min-h-[58px] items-center">
        {crops.length === 0 ? (
          <span className="text-xs text-slate-500 italic">
            Load a Unit List screenshot to inspect adaptive binarized crops and ▲ filtering.
          </span>
        ) : (
          crops.map((crop) => (
            <div
              key={crop.key}
              className={`flex flex-col items-center bg-[#0b161a] px-2 py-1 rounded border ${
                crop.isBoosted ? 'border-amber-500/60' : 'border-[#1d353e]'
              }`}
            >
              <span className="text-[10px] font-medium mb-1" style={{ color: crop.color }}>
                {crop.label}
                {crop.isBoosted ? ' ▲' : ''}
              </span>
              <img
                src={crop.dataUrl}
                alt={`Row ${selectedRow + 1} ${crop.label}`}
                className="h-8 w-auto rounded border border-[#2c4e5b] bg-white"
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
