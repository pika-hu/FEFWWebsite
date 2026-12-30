import type { AppPage } from '../types/saveSlot';

interface HeaderProps {
  activePage: AppPage;
  savedSlotCount: number;
  onNavigate: (page: AppPage) => void;
}

export function Header({ activePage, savedSlotCount, onNavigate }: HeaderProps) {
  const navLinkClass = (isActive: boolean) =>
    `px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1.5 ${
      isActive
        ? 'bg-amber-400/15 text-amber-300 border-amber-400/40'
        : 'bg-[#0b161a] text-slate-300 border-[#243f49] hover:text-white hover:bg-[#152931]'
    }`;

  return (
    <header className="bg-[#102026] border-b border-[#243f49] px-4 py-3 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        <a
          href="#extractor"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('extractor');
          }}
          className="flex items-center gap-3 group"
        >
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 font-serif-fe font-bold text-lg">
            FW
          </div>
          <div>
            <h1 className="font-serif-fe text-lg sm:text-xl font-bold text-amber-300 tracking-wide group-hover:text-amber-200 transition">
              Fire Emblem: Fortune’s Weave Stat Extractor
            </h1>
          </div>
        </a>

        {/* Site Navigation */}
        <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-2">
          <a
            href="#extractor"
            aria-current={activePage === 'extractor' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('extractor');
            }}
            className={navLinkClass(activePage === 'extractor')}
          >
            Unit Stat Extractor
          </a>
          <a
            href="#saved-rosters"
            aria-current={activePage === 'saved-rosters' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('saved-rosters');
            }}
            className={navLinkClass(activePage === 'saved-rosters')}
          >
            <span>Saved Rosters</span>
            {savedSlotCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none bg-[#183039] border border-[#2c515e] text-amber-200">
                {savedSlotCount}
              </span>
            )}
          </a>
          <a
            href="#view-roster"
            aria-current={activePage === 'view-roster' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('view-roster');
            }}
            className={navLinkClass(activePage === 'view-roster')}
          >
            View Roster
          </a>
        </nav>
      </div>
    </header>
  );
}
