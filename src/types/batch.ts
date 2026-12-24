export type BatchItemStatus =
  | 'calibrating'
  | 'pending'
  | 'processing'
  | 'done'
  | 'needs-review'
  | 'skipped'
  | 'error';

export interface BatchQueueItem<TReview = unknown> {
  id: string;
  file: File;
  name: string;
  status: BatchItemStatus;
  summary?: string;
  reviewData?: TReview;
}

export function sortImageFilesNaturally(files: File[]): File[] {
  return [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  );
}

export function createBatchQueue<TReview = unknown>(files: File[]): BatchQueueItem<TReview>[] {
  const sorted = sortImageFilesNaturally(files);
  const stamp = Date.now();
  return sorted.map((file, idx) => ({
    id: `${stamp}-${idx}-${file.name}`,
    file,
    name: file.name,
    status: idx === 0 ? 'calibrating' : 'pending',
    summary: idx === 0 ? 'Loaded for calibration' : 'Queued',
  }));
}
