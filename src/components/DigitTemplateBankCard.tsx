import { DIGITS, countLoadedTemplates } from '../services/digitTemplates';
import type { DigitTemplateBank } from '../types/unit';

interface DigitTemplateBankCardProps {
  templates: DigitTemplateBank;
  useTemplateMatch: boolean;
  onToggleUseTemplateMatch: (checked: boolean) => void;
  onAutoExtract: () => void;
  onCopyJson: () => void;
  onClearTemplates: () => void;
}

export function DigitTemplateBankCard({
  templates,
  useTemplateMatch,
  onToggleUseTemplateMatch,
  onAutoExtract,
  onCopyJson,
  onClearTemplates,
}: DigitTemplateBankCardProps) {
  const count = countLoadedTemplates(templates);

  return (
    <details className="bg-[#102026] border border-[#243f49] rounded-xl p-3 sm:p-4 text-xs" open>
      <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-2 select-none">
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-amber-300/90">
            Digit Template Bank (0–9)
          </span>
          <span className="px-2 py-0.5 rounded bg-[#182e36] text-slate-300 font-mono text-[11px]">
            {count} / 10
          </span>
        </div>
        <label
          className="flex items-center gap-1.5 text-slate-300 cursor-pointer"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={useTemplateMatch}
            onChange={(e) => onToggleUseTemplateMatch(e.target.checked)}
            className="accent-amber-400 rounded"
          />
          <span>Use Template Matching for Stats</span>
        </label>
      </summary>

      <div className="mt-3 space-y-3">
        <p className="text-[11px] text-slate-400">
          Template matching reads stat digits in ~5 ms and eliminates Tesseract misreads (like{' '}
          <strong>5</strong> in HP). Load your <strong>Ultand</strong> screenshot (has 0–8) or any
          screenshot and click <strong>Auto-Extract</strong> to populate slots, then{' '}
          <strong>Copy Base64 JSON</strong> to hardcode them as defaults.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onAutoExtract}
            className="px-2.5 py-1.5 bg-sky-700 hover:bg-sky-600 text-white rounded font-medium transition cursor-pointer"
          >
            Auto-Extract Digits from Current Image
          </button>
          <button
            type="button"
            onClick={onCopyJson}
            className="px-2.5 py-1.5 bg-[#19313a] hover:bg-[#22424e] border border-[#2d5361] text-slate-200 rounded font-medium transition cursor-pointer"
          >
            Copy Base64 JSON
          </button>
          <button
            type="button"
            onClick={onClearTemplates}
            className="px-2.5 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/60 text-rose-200 rounded font-medium transition cursor-pointer"
          >
            Clear Templates
          </button>
        </div>

        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-1">
          {DIGITS.map((digit) => {
            const dataUrl = templates[digit];
            return (
              <div
                key={digit}
                className="flex flex-col items-center bg-[#0b161a] border border-[#1d353e] rounded p-1.5"
              >
                <span
                  className={`text-[10px] font-bold mb-1 ${
                    dataUrl ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {digit}
                </span>
                {dataUrl ? (
                  <img
                    src={dataUrl}
                    alt={`digit ${digit}`}
                    className="h-7 w-auto bg-white rounded border border-[#2c4e5b]"
                  />
                ) : (
                  <div className="h-7 w-5 flex items-center justify-center border border-dashed border-[#2b4c58] rounded text-[9px] text-slate-600">
                    —
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}
