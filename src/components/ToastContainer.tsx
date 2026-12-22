import type { ActiveToast } from '../hooks/useToasts';
import type { ToastTone } from '../types/unit';

const TONE_CLASSES: Record<ToastTone, string> = {
  info: 'bg-[#163039] border-[#2d5a6b] text-slate-100',
  success: 'bg-emerald-950/90 border-emerald-500/60 text-emerald-200',
  warn: 'bg-amber-950/90 border-amber-500/60 text-amber-200',
  error: 'bg-rose-950/90 border-rose-500/60 text-rose-200',
};

interface ToastContainerProps {
  toasts: ActiveToast[];
}

export function ToastContainer({ toasts }: ToastContainerProps) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`px-3.5 py-2 rounded-lg border text-xs font-medium shadow-lg transition-opacity duration-300 ${
            TONE_CLASSES[toast.tone]
          } ${toast.leaving ? 'opacity-0' : 'opacity-100'}`}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}
