export function Header() {
  return (
    <header className="bg-[#102026] border-b border-[#243f49] px-4 py-3 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        <a href="./" className="flex items-center gap-3 group">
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
        <nav aria-label="Main navigation" className="flex items-center gap-2">
          <a
            href="./"
            aria-current="page"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400/15 text-amber-300 border border-amber-400/40 hover:bg-amber-400/20 transition"
          >
            Unit Stat Extractor
          </a>
        </nav>
      </div>
    </header>
  );
}
