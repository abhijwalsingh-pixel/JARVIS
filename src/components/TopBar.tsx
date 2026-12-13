import { Code2, Cpu, MessageSquare, RotateCcw, SlidersHorizontal } from 'lucide-react';

export type DockTab = 'physics' | 'subjects';

interface TopBarProps {
  activeTab: DockTab;
  dockOpen: boolean;
  chatOpen: boolean;
  onSelectDockTab: (tab: DockTab) => void;
  onToggleChat: () => void;
  onOpenCodeModal: () => void;
  onResetView: () => void;
}

export function TopBar({
  activeTab,
  dockOpen,
  chatOpen,
  onSelectDockTab,
  onToggleChat,
  onOpenCodeModal,
  onResetView,
}: TopBarProps) {
  return (
    <header className="h-14 shrink-0 border-b border-slate-800/80 bg-[#050c18] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-8 z-30">
      <div className="flex items-center gap-2 shrink-0">
        <span
          className="inline-block w-2.5 h-2.5 rounded-xs"
          style={{ backgroundColor: 'var(--holo-accent)' }}
          aria-hidden="true"
        />
        <span className="font-display text-sm sm:text-lg font-semibold tracking-wider text-slate-100 whitespace-nowrap">
          J.A.R.V.I.S.<span className="hidden sm:inline"> Studio</span>
        </span>
      </div>

      <nav className="flex items-center gap-0.5 sm:gap-2 overflow-x-auto" aria-label="Studio sections">
        <button
          type="button"
          onClick={() => onSelectDockTab('subjects')}
          className={`inline-flex items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            dockOpen && activeTab === 'subjects'
              ? 'bg-slate-800 text-white border border-slate-600'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent'
          }`}
        >
          <Cpu className="hidden sm:inline-block w-3.5 h-3.5" />
          <span>Hologram</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDockTab('physics')}
          className={`inline-flex items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            dockOpen && activeTab === 'physics'
              ? 'bg-slate-800 text-white border border-slate-600'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent'
          }`}
        >
          <SlidersHorizontal className="hidden sm:inline-block w-3.5 h-3.5" />
          <span className="hidden sm:inline">Physics Lab</span>
          <span className="sm:hidden">Physics</span>
        </button>

        <button
          type="button"
          onClick={onToggleChat}
          aria-expanded={chatOpen}
          className={`inline-flex items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            chatOpen
              ? 'bg-slate-800 text-white border border-slate-600'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent'
          }`}
        >
          <MessageSquare className="hidden sm:inline-block w-3.5 h-3.5" />
          <span className="hidden sm:inline">AI Assistant</span>
          <span className="sm:hidden">AI</span>
        </button>

        <button
          type="button"
          onClick={onOpenCodeModal}
          className="inline-flex items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-sm font-medium whitespace-nowrap shrink-0 text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent transition-colors cursor-pointer"
        >
          <Code2 className="hidden sm:inline-block w-3.5 h-3.5" />
          <span>Code</span>
        </button>
      </nav>

      <button
        type="button"
        onClick={onResetView}
        className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-950 transition-opacity hover:opacity-90 cursor-pointer"
        style={{ backgroundColor: 'var(--holo-accent)' }}
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Reset View</span>
        <span className="sm:hidden">Reset</span>
      </button>
    </header>
  );
}
