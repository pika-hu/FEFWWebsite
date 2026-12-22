import { DIGITS, countLoadedTemplates } from '../services/digitTemplates';
import type { DigitTemplateBank } from '../types/unit';

interface DigitTemplateBankCardProps {
  templates: DigitTemplateBank;
  customOverrides: DigitTemplateBank;
  useTemplateMatch: boolean;
  onToggleUseTemplateMatch: (checked: boolean) => void;
  onAutoExtract: () => void;
  onCopyJson: () => void;
  onDownloadJson: () => void;
  onResetToDefaults: () => void;
}

export function DigitTemplateBankCard({
  templates,
  customOverrides,
  useTemplateMatch,
  onToggleUseTemplateMatch,
  onAutoExtract,
  onCopyJson,
  onDownloadJson,
  onResetToDefaults,
}: DigitTemplateBankCardProps) {
  const count = countLoadedTemplates(templates);
  const customCount = countLoadedTemplates(customOverrides);

  return (
    <details className="bg-[#102026] border border-[#243f49] rounded-xl p-3 sm:p-4 text-xs">
      <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-2 select-none">
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-amber-300/90">
            Digit Template Bank (0–9)
          </span>
          <span className="px-2 py-0.5 rounded bg-[#182e36] text-slate-300 font-mono text-[11px]">
            {count} / 10 {customCount > 0 ? `(${customCount} custom)` : '(built-in)'}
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
          Built-in templates (0–9) are preloaded automatically so template matching works out of the
          box. You can optionally extract custom overrides from your own capture setup, download{' '}
          <code className="text-slate-300">digits.json</code> to update the repo defaults, or reset
          back to defaults at any time.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onAutoExtract}
            className="px-2.5 py-1.5 bg-sky-700 hover:bg-sky-600 text-white rounded font-medium transition cursor-pointer"
          >
            Auto-Extract Custom Overrides
          </button>
          <button
            type="button"
            onClick={onDownloadJson}
            className="px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 rounded font-medium transition cursor-pointer"
          >
            Download digits.json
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
            onClick={onResetToDefaults}
            className="px-2.5 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/60 text-rose-200 rounded font-medium transition cursor-pointer"
          >
            Reset to Defaults
          </button>
        </div>

        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-1">
          {DIGITS.map((digit) => {
            const dataUrl = templates[digit];
            const isCustom = Boolean(customOverrides[digit]);
            return (
              <div
                key={digit}
                title={isCustom ? `Digit ${digit} (custom local override)` : `Digit ${digit} (built-in default)`}
                className={`flex flex-col items-center bg-[#0b161a] border rounded p-1.5 ${
                  isCustom ? 'border-amber-500/60' : 'border-[#1d353e]'
                }`}
              >
                <span
                  className={`text-[10px] font-bold mb-1 ${
                    isCustom
                      ? 'text-amber-300'
                      : dataUrl
                        ? 'text-emerald-400'
                        : 'text-slate-500'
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
