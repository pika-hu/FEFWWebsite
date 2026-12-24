import { useState } from 'react';
import type { BatchItemStatus, BatchQueueItem } from '../types/batch';

const STATUS_BADGE: Record<BatchItemStatus, { label: string; classes: string }> = {
  calibrating: {
    label: 'Calibrating',
    classes: 'bg-sky-950/80 border-sky-500/50 text-sky-300',
  },
  pending: {
    label: 'Queued',
    classes: 'bg-[#152830] border-[#274550] text-slate-400',
  },
  processing: {
    label: 'Scanning...',
    classes: 'bg-amber-950/80 border-amber-400/60 text-amber-300 animate-pulse',
  },
  done: {
    label: '✓ Saved',
    classes: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300',
  },
  'needs-review': {
    label: '⚠ Review',
    classes: 'bg-amber-950/90 border-amber-500/70 text-amber-200',
  },
  skipped: {
    label: 'Skipped',
    classes: 'bg-slate-800/90 border-slate-600 text-slate-300',
  },
  error: {
    label: '✕ Error',
    classes: 'bg-rose-950/80 border-rose-500/60 text-rose-300',
  },
};

interface BatchQueuePanelProps<TReview> {
  items: BatchQueueItem<TReview>[];
  activeIndex: number;
  isRunning: boolean;
  onRunBatch: () => void;
  onCancelBatch: () => void;
  onClearQueue: () => void;
  onSelectItem: (index: number) => void;
}

export function BatchQueuePanel<TReview>({
  items,
  activeIndex,
  isRunning,
  onRunBatch,
  onCancelBatch,
  onClearQueue,
  onSelectItem,
}: BatchQueuePanelProps<TReview>) {
  const [filterReviewOnly, setFilterReviewOnly] = useState(false);

  if (items.length <= 1) return null;

  const total = items.length;
  const doneCount = items.filter((i) => i.status === 'done').length;
  const reviewCount = items.filter((i) => i.status === 'needs-review').length;
  const skippedCount = items.filter((i) => i.status === 'skipped').length;
  const errorCount = items.filter((i) => i.status === 'error').length;
  const runnableCount = items.filter(
    (i) => i.status === 'pending' || i.status === 'calibrating',
  ).length;
  const completedCount = doneCount + reviewCount + skippedCount + errorCount;
  const progressPct = Math.round((completedCount / total) * 100);

  const visibleItems =
    filterReviewOnly && reviewCount > 0
      ? items
          .map((item, idx) => ({ item, idx }))
          .filter(({ item }) => item.status === 'needs-review' || item.status === 'error')
      : items.map((item, idx) => ({ item, idx }));

  return (
    <div className="bg-[#102026] border border-amber-500/35 rounded-xl p-3 sm:p-4 flex flex-col gap-3 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Batch Image Queue ({total})
            </span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#182e36] text-slate-300">
              {completedCount} / {total} processed
            </span>
            {reviewCount > 0 && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/50 text-amber-200">
                {reviewCount} need review
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {isRunning
              ? 'Processing batch using your locked viewport & calibration settings...'
              : runnableCount > 0
                ? 'Verify Image 1 alignment & extracted stats below, then click Run Batch to process the rest.'
                : reviewCount > 0
                  ? 'Batch finished — click any ⚠ Review item below to reload it and fix flagged fields.'
                  : 'Batch finished — all images processed cleanly!'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {reviewCount > 0 && (
            <button
              type="button"
              onClick={() => setFilterReviewOnly((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                filterReviewOnly
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[#182f37] hover:bg-[#22414c] border-[#2c515e] text-slate-200'
              }`}
            >
              {filterReviewOnly ? `Showing Review (${reviewCount})` : `Filter Review (${reviewCount})`}
            </button>
          )}

          {isRunning ? (
            <button
              type="button"
              onClick={onCancelBatch}
              className="px-3 py-1.5 bg-rose-700 hover:bg-rose-600 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
            >
              Cancel Batch
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={runnableCount === 0}
                onClick={onRunBatch}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-semibold rounded-lg transition shadow cursor-pointer"
              >
                {completedCount > 0 && runnableCount > 0
                  ? `Run Remaining (${runnableCount})`
                  : `Run Batch (${runnableCount})`}
              </button>
              <button
                type="button"
                onClick={onClearQueue}
                className="px-2.5 py-1.5 bg-[#182f37] hover:bg-[#22414c] border border-[#2c515e] text-slate-300 text-xs font-medium rounded-lg transition cursor-pointer"
              >
                Clear Queue
              </button>
            </>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 bg-[#091317] rounded-full overflow-hidden border border-[#1c333c]">
        <div
          className={`h-full transition-all duration-300 ${
            reviewCount > 0 && !isRunning ? 'bg-amber-400' : 'bg-emerald-400'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Scrollable clickable queue list */}
      <div className="max-h-[190px] overflow-y-auto pr-1 space-y-1">
        {visibleItems.map(({ item, idx }) => {
          const badge = STATUS_BADGE[item.status];
          const isActive = idx === activeIndex;
          return (
            <button
              key={item.id}
              type="button"
              disabled={isRunning}
              onClick={() => onSelectItem(idx)}
              className={`w-full text-left px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-xs transition ${
                isActive
                  ? 'bg-[#162d36] border-sky-400/70'
                  : 'bg-[#0b161a] border-[#1d343d] hover:border-[#2e5260]'
              } ${isRunning ? 'cursor-default' : 'cursor-pointer'}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10px] font-mono text-slate-500 w-5 shrink-0">
                  #{idx + 1}
                </span>
                <span className="truncate text-slate-200 font-medium">{item.name}</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {item.summary && (
                  <span className="text-[11px] text-slate-400 hidden sm:inline max-w-[220px] truncate">
                    {item.summary}
                  </span>
                )}
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded border font-medium whitespace-nowrap ${badge.classes}`}
                >
                  {badge.label}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
