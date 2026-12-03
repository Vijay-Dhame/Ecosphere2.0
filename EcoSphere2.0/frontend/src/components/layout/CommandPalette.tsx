import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard, MessageSquare, Bell, FileText,
  Leaf, Search, ArrowRight
} from 'lucide-react';
import { cn } from '@/lib/utils';

const commands = [
  { id: 'dashboard', label: 'Go to Dashboard', description: 'Real-time environmental monitoring', icon: LayoutDashboard, to: '/dashboard', group: 'Navigation' },
  { id: 'chat', label: 'Open AI Chat', description: 'Ask EcoSphere agents a question', icon: MessageSquare, to: '/chat', group: 'Navigation' },
  { id: 'alerts', label: 'View Alerts Feed', description: 'Active threshold exceedances', icon: Bell, to: '/alerts', group: 'Navigation' },
  { id: 'reports', label: 'Generate Reports', description: 'Export PDF environmental reports', icon: FileText, to: '/reports', group: 'Navigation' },
  { id: 'styleguide', label: 'Open Style Guide', description: 'Design system & components', icon: Leaf, to: '/style-guide', group: 'Navigation' },
  { id: 'ask-pm25', label: 'Ask: PM2.5 levels in Pune', description: 'Quick query to PollutionAgent', icon: MessageSquare, to: '/chat?q=What+is+the+current+PM2.5+in+Pune?', group: 'Quick Queries' },
  { id: 'ask-water', label: 'Ask: Water quality status', description: 'Quick query to WaterQualityAgent', icon: MessageSquare, to: '/chat?q=What+is+the+water+quality+status+for+Pune+today?', group: 'Quick Queries' },
  { id: 'ask-carbon', label: 'Ask: Carbon emissions by sector', description: 'Quick query to CarbonEmissionAgent', icon: MessageSquare, to: '/chat?q=What+are+the+top+carbon+emitting+sectors+in+India?', group: 'Quick Queries' },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    function onKeydown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKeydown);
    return () => document.removeEventListener('keydown', onKeydown);
  }, []);

  function runCommand(to: string) {
    setOpen(false);
    setQuery('');
    navigate(to);
  }

  const groups = [...new Set(commands.map((c) => c.group))];

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#141F1C]/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />

          {/* Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="fixed top-[20%] left-1/2 -translate-x-1/2 z-50 w-full max-w-lg"
          >
            <Command
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] shadow-[0_20px_60px_rgba(0,0,0,0.3)] overflow-hidden"
              shouldFilter={true}
            >
              {/* Search input */}
              <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--color-border)]">
                <Search size={16} className="text-[var(--color-text-subtle)] flex-shrink-0" />
                <Command.Input
                  value={query}
                  onValueChange={setQuery}
                  placeholder="Search commands, pages, quick queries…"
                  className="flex-1 bg-transparent text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-subtle)] outline-none font-sans"
                  autoFocus
                />
                <kbd className="text-2xs font-mono bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded px-1.5 py-0.5 text-[var(--color-text-subtle)]">
                  esc
                </kbd>
              </div>

              {/* Results */}
              <Command.List className="max-h-80 overflow-y-auto p-2">
                <Command.Empty className="py-8 text-center text-sm text-[var(--color-text-subtle)]">
                  No commands found for "{query}"
                </Command.Empty>

                {groups.map((group) => (
                  <Command.Group
                    key={group}
                    heading={
                      <span className="px-2 py-1.5 text-2xs font-semibold uppercase tracking-widest text-[var(--color-text-subtle)]">
                        {group}
                      </span>
                    }
                  >
                    {commands
                      .filter((c) => c.group === group)
                      .map((cmd) => (
                        <Command.Item
                          key={cmd.id}
                          value={`${cmd.label} ${cmd.description}`}
                          onSelect={() => runCommand(cmd.to)}
                          className={cn(
                            'flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-md)] text-sm cursor-pointer transition-colors',
                            'data-[selected=true]:bg-[var(--color-primary)] data-[selected=true]:text-white',
                            'text-[var(--color-text)] hover:bg-[var(--color-bg-subtle)]',
                          )}
                        >
                          <cmd.icon size={14} className="flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium leading-tight">{cmd.label}</p>
                            <p className="text-xs opacity-70 leading-tight mt-0.5 truncate">{cmd.description}</p>
                          </div>
                          <ArrowRight size={12} className="opacity-40 flex-shrink-0" />
                        </Command.Item>
                      ))}
                  </Command.Group>
                ))}
              </Command.List>

              {/* Footer */}
              <div className="px-4 py-2 border-t border-[var(--color-border)] flex items-center gap-3 text-2xs text-[var(--color-text-subtle)]">
                <span><kbd className="font-mono bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded px-1 py-0.5">↑↓</kbd> navigate</span>
                <span><kbd className="font-mono bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded px-1 py-0.5">↵</kbd> select</span>
                <span><kbd className="font-mono bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded px-1 py-0.5">esc</kbd> close</span>
              </div>
            </Command>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
