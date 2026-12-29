import { useRef, type FormEvent } from 'react';
import { LEFT_STAT_KEYS, RIGHT_STAT_KEYS, STAT_KEYS, STAT_LABELS } from '../data/rois';
import type { ChecksumFixSuggestion } from '../services/digitTemplates';
import { computeChecksum } from '../services/rosterStore';
import type { BoostedStatMap, OcrBadgeState, StatKey, UnitFormState } from '../types/unit';

const BADGE_CLASSES: Record<OcrBadgeState['tone'], string> = {
  idle: 'bg-[#193038] text-slate-300',
  working: 'bg-amber-950 text-amber-300 border border-amber-600/40',
  matching: 'bg-sky-950 text-sky-300 border border-sky-600/40',
  verified: 'bg-emerald-950 text-emerald-300 border border-emerald-500/40',
  warn: 'bg-amber-950 text-amber-300 border border-amber-500/40',
  error: 'bg-rose-950 text-rose-300 border border-rose-500/40',
};

interface UnitEditorCardProps {
  form: UnitFormState;
  boostedStats: BoostedStatMap;
  ocrBadge: OcrBadgeState;
  hasEditedOrScanned: boolean;
  suspectFields?: Partial<Record<StatKey | 'rating', string>>;
  checksumSuggestion?: ChecksumFixSuggestion | null;
  onFieldChange: (key: keyof UnitFormState, value: string) => void;
  onToggleBoostedStat: (key: StatKey) => void;
  onApplyChecksumSuggestion?: (suggestion: ChecksumFixSuggestion, saveImmediately: boolean) => void;
  onSubmit: () => void;
}

export function UnitEditorCard({
  form,
  boostedStats,
  ocrBadge,
  hasEditedOrScanned,
  suspectFields,
  checksumSuggestion,
  onFieldChange,
  onToggleBoostedStat,
  onApplyChecksumSuggestion,
  onSubmit,
}: UnitEditorCardProps) {
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const { sum, rating, isValid } = computeChecksum(form);
  const isRatingBoosted = STAT_KEYS.some((k) => Boolean(boostedStats[k]));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      nameInputRef.current?.focus();
    }
    onSubmit();
  };

  const renderChecksumBanner = () => {
    if (!hasEditedOrScanned && sum === 0 && rating === 0) {
      return (
        <div className="mb-3 px-3 py-2 rounded-lg border border-[#26434e] bg-[#0c181d] flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-bold">•</span>
            <span className="text-slate-300">Rating Checksum: Waiting for scan</span>
          </div>
          <span className="font-mono text-[11px] text-slate-400">0 / 0</span>
        </div>
      );
    }

    if (isValid) {
      return (
        <div className="mb-3 px-3 py-2 rounded-lg border border-emerald-500/50 bg-emerald-950/40 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="text-emerald-400 font-bold">✓</span>
            <span className="text-emerald-200 font-medium">
              Valid: 8 Basic Stats equal Rating
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-300">
            Sum: {sum} / Rating: {rating}
          </span>
        </div>
      );
    }

    const diff = sum - rating;
    const diffLabel = diff > 0 ? `+${diff}` : `${diff}`;

    return (
      <div className="mb-3 px-3 py-2 rounded-lg border border-amber-500/50 bg-amber-950/40 flex flex-col gap-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-amber-400 font-bold">⚠</span>
            <span className="text-amber-200 font-medium">
              {rating === 0
                ? 'Enter or scan Rating to verify stats'
                : `Mismatch (${diffLabel} vs Rating) — check highlighted digits`}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-300 shrink-0">
            Sum: {sum} / Rating: {rating}
          </span>
        </div>

        {checksumSuggestion && onApplyChecksumSuggestion && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-amber-500/30">
            <span className="text-[11px] text-amber-100" title={checksumSuggestion.reason}>
              Suggested fix:{' '}
              <strong className="text-amber-300">
                {checksumSuggestion.label} {checksumSuggestion.fromValue} →{' '}
                {checksumSuggestion.toValue}
              </strong>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onApplyChecksumSuggestion(checksumSuggestion, false)}
                className="px-2 py-0.5 bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-200 rounded text-[11px] font-medium transition cursor-pointer"
              >
                Apply Fix
              </button>
              <button
                type="button"
                onClick={() => onApplyChecksumSuggestion(checksumSuggestion, true)}
                className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[11px] font-semibold transition cursor-pointer"
              >
                Apply &amp; Save
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderStatColumn = (keys: readonly StatKey[]) => (
    <div className="space-y-2">
      {keys.map((key) => {
        const isBoosted = Boolean(boostedStats[key]);
        const suspectReason = !isValid ? suspectFields?.[key] : undefined;
        return (
          <div key={key} className="flex items-center justify-between gap-2">
            <label
              htmlFor={`in_${key}`}
              title={suspectReason}
              className={`text-xs font-medium w-11 flex items-center gap-1 ${
                suspectReason ? 'text-amber-300' : 'text-slate-300'
              }`}
            >
              <span>{STAT_LABELS[key]}</span>
              {suspectReason && (
                <span className="text-[10px] text-amber-400" aria-label="Suspect digit">
                  ⚠
                </span>
              )}
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id={`in_${key}`}
                type="number"
                min={0}
                max={99}
                title={suspectReason}
                value={form[key]}
                onChange={(e) => onFieldChange(key, e.target.value)}
                className={`w-16 border focus:border-amber-400 focus:outline-none rounded px-2 py-1 text-right font-semibold ${
                  suspectReason
                    ? 'bg-amber-950/40 border-amber-400 ring-1 ring-amber-400/50 text-amber-200'
                    : isBoosted
                      ? 'bg-[#081014] border-amber-500/60 text-amber-300'
                      : 'bg-[#081014] border-[#274550] text-white'
                }`}
              />
              <button
                type="button"
                aria-pressed={isBoosted}
                onClick={() => onToggleBoostedStat(key)}
                title={
                  isBoosted
                    ? `${STAT_LABELS[key]} is boosted (▲) — click to clear`
                    : `Mark ${STAT_LABELS[key]} as boosted (▲)`
                }
                className={`w-6 h-7 flex items-center justify-center rounded border text-[10px] font-bold transition cursor-pointer ${
                  isBoosted
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-[#0a1418] border-[#223c46] text-slate-500 hover:text-amber-300 hover:border-amber-500/50'
                }`}
              >
                ▲
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl p-4 shadow-lg">
      <div className="flex items-center justify-between gap-2 border-b border-[#203942] pb-3 mb-3">
        <div>
          <h2 className="font-serif-fe text-base font-bold text-amber-300">
            Extracted Unit Stats or Manual Entry
          </h2>
          <p className="text-[11px] text-slate-400">
            Edit any field manually or toggle ▲ for boosted stats before saving
          </p>
        </div>
        <span
          className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${BADGE_CLASSES[ocrBadge.tone]}`}
        >
          {ocrBadge.label}
        </span>
      </div>

      {renderChecksumBanner()}

      <form onSubmit={handleSubmit} className="space-y-3 text-sm">
        {/* Identity Row: Name & Class */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="in_name" className="block text-[11px] font-medium text-slate-400 mb-1">
              Character Name
            </label>
            <input
              ref={nameInputRef}
              id="in_name"
              type="text"
              placeholder="e.g. Cai, Esmeralda"
              value={form.name}
              onChange={(e) => onFieldChange('name', e.target.value)}
              className="w-full bg-[#0a1418] border border-[#274550] focus:border-amber-400 focus:outline-none rounded-lg px-2.5 py-1.5 text-white font-medium"
            />
          </div>
          <div>
            <label htmlFor="in_class" className="block text-[11px] font-medium text-slate-400 mb-1">
              Class
            </label>
            <input
              id="in_class"
              type="text"
              placeholder="e.g. Caladrius"
              value={form.class}
              onChange={(e) => onFieldChange('class', e.target.value)}
              className="w-full bg-[#0a1418] border border-[#274550] focus:border-amber-400 focus:outline-none rounded-lg px-2.5 py-1.5 text-white font-medium"
            />
          </div>
        </div>

        {/* Core Vitals Row: Lv, HP, Rating */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div>
            <label htmlFor="in_lv" className="block text-[11px] text-amber-300/90 mb-1">
              Lv
            </label>
            <input
              id="in_lv"
              type="number"
              min={1}
              max={99}
              value={form.lv}
              onChange={(e) => onFieldChange('lv', e.target.value)}
              className="w-full bg-[#0a1418] border border-[#274550] focus:border-amber-400 focus:outline-none rounded-lg px-2 py-1.5 text-center font-semibold text-white"
            />
          </div>
          <div>
            <label htmlFor="in_hp" className="block text-[11px] text-emerald-300/90 mb-1">
              HP
            </label>
            <input
              id="in_hp"
              type="number"
              min={1}
              max={150}
              value={form.hp}
              onChange={(e) => onFieldChange('hp', e.target.value)}
              className="w-full bg-[#0a1418] border border-[#274550] focus:border-amber-400 focus:outline-none rounded-lg px-2 py-1.5 text-center font-semibold text-white"
            />
          </div>
          <div>
            <label
              htmlFor="in_rating"
              title={!isValid ? suspectFields?.rating : undefined}
              className="flex items-center justify-between text-[11px] text-amber-400 font-semibold mb-1"
            >
              <span>
                Rating{!isValid && suspectFields?.rating ? ' ⚠' : ''}
              </span>
              {isRatingBoosted && (
                <span
                  className="text-[10px] text-amber-300"
                  title="Auto-marked boosted because one or more basic stats are boosted"
                >
                  ▲ Boosted
                </span>
              )}
            </label>
            <input
              id="in_rating"
              type="number"
              min={0}
              max={999}
              title={!isValid ? suspectFields?.rating : undefined}
              value={form.rating}
              onChange={(e) => onFieldChange('rating', e.target.value)}
              className={`w-full border focus:border-amber-400 focus:outline-none rounded-lg px-2 py-1.5 text-center font-bold text-amber-300 ${
                !isValid && suspectFields?.rating
                  ? 'bg-amber-950/40 border-amber-400 ring-1 ring-amber-400/50'
                  : isRatingBoosted
                    ? 'bg-[#132329] border-amber-400'
                    : 'bg-[#132329] border-amber-500/40'
              }`}
            />
          </div>
        </div>

        {/* 8 Basic Stats (Matches exact 2x4 UI layout) */}
        <div className="pt-1">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Basic Stats (Sum = Rating)
            </span>
            <span className="text-[10px] text-slate-500">Toggle ▲ if boosted</span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 bg-[#0c181d] border border-[#1f3740] rounded-lg p-3">
            {renderStatColumn(LEFT_STAT_KEYS)}
            {renderStatColumn(RIGHT_STAT_KEYS)}
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg text-sm transition shadow cursor-pointer"
        >
          Save Unit to Local Cache
        </button>
      </form>
    </div>
  );
}
