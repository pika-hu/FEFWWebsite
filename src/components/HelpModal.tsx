import { useEffect } from 'react';
import {
  HELP_MODAL_SUBTITLE,
  HELP_MODAL_TITLE,
  HELP_SECTIONS,
} from '../data/helpContent';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function HelpModal({ isOpen, onClose }: HelpModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] bg-[#102026] border border-[#2c4e5b] rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 bg-[#0c181d] border-b border-[#243f49]">
          <div>
            <h2
              id="help-modal-title"
              className="font-serif-fe text-lg font-bold text-amber-300 tracking-wide"
            >
              {HELP_MODAL_TITLE}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">{HELP_MODAL_SUBTITLE}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help guide"
            className="w-7 h-7 rounded-lg bg-[#162b33] hover:bg-[#1f3c47] border border-[#2a4a56] text-slate-300 hover:text-white flex items-center justify-center text-sm font-bold transition cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-5 py-4 space-y-4 text-xs">
          {HELP_SECTIONS.map((section) => (
            <section
              key={section.id}
              className="bg-[#0b161a] border border-[#1e353e] rounded-lg p-3.5 space-y-2"
            >
              <h3 className="text-sm font-semibold text-amber-300/95">{section.title}</h3>
              {section.intro && (
                <p className="text-slate-400 leading-relaxed">{section.intro}</p>
              )}
              <dl className="space-y-2 pt-1">
                {section.items.map((item) => (
                  <div
                    key={item.term}
                    className="pl-2.5 border-l-2 border-[#274550] space-y-0.5"
                  >
                    <dt className="font-semibold text-slate-200">{item.term}</dt>
                    <dd className="text-slate-400 leading-relaxed">{item.description}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#0c181d] border-t border-[#243f49] flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
