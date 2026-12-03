import { NavLink, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard, MessageSquare, Bell, FileText,
  LogOut, Leaf, MapPin, ChevronRight, Keyboard
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import { Badge } from '@/components/ui/Badge';
import { toast } from 'sonner';

const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', description: 'Real-time monitoring' },
  { to: '/chat', icon: MessageSquare, label: 'AI Chat', description: 'Ask EcoSphere agents' },
  { to: '/alerts', icon: Bell, label: 'Alerts', description: 'Threshold exceedances', badge: 'live' },
  { to: '/reports', icon: FileText, label: 'Reports', description: 'Generate & export' },
];

export function Sidebar() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    toast.success('Signed out successfully');
    navigate('/login');
  }

  return (
    <aside className="w-[240px] flex-shrink-0 flex flex-col h-full border-r border-[var(--color-border)] bg-[var(--color-sidebar-bg)]">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-[var(--color-border)]">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[var(--color-primary)] flex items-center justify-center flex-shrink-0">
            <Leaf size={14} className="text-white" />
          </div>
          <div>
            <p className="font-display text-base font-medium text-[var(--color-text)] leading-tight">
              EcoSphere
            </p>
            <p className="text-2xs text-[var(--color-text-subtle)] font-mono">
              AI Platform v1.0
            </p>
          </div>
        </div>
      </div>

      {/* Location badge */}
      <div className="px-5 py-3 border-b border-[var(--color-border)]">
        <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-subtle)]">
          <MapPin size={11} className="flex-shrink-0" />
          <span>Pune, India</span>
          <span className="text-[var(--color-border)]">·</span>
          <span className="font-mono">18.52°N 73.86°E</span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
        <p className="px-2 py-1.5 text-2xs font-semibold uppercase tracking-widest text-[var(--color-text-subtle)]">
          Monitoring
        </p>
        {navItems.map((item) => (
          <SidebarNavItem key={item.to} {...item} />
        ))}

        <div className="pt-3">
          <p className="px-2 py-1.5 text-2xs font-semibold uppercase tracking-widest text-[var(--color-text-subtle)]">
            Reference
          </p>
          <NavLink to="/style-guide" className={({ isActive }) =>
            cn('flex items-center gap-2.5 px-2 py-2 rounded-[var(--radius-md)] text-sm transition-colors',
              isActive
                ? 'bg-[var(--color-primary)] text-white'
                : 'text-[var(--color-text-muted)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text)]')
          }>
            <Leaf size={14} />
            <span>Style Guide</span>
          </NavLink>
        </div>
      </nav>

      {/* Keyboard shortcut hint */}
      <div className="px-4 py-2 border-t border-[var(--color-border)]">
        <button
          className="flex items-center gap-1.5 text-xs text-[var(--color-text-subtle)] hover:text-[var(--color-text)] transition-colors w-full"
          onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true }))}
        >
          <Keyboard size={11} />
          <span>Command palette</span>
          <kbd className="ml-auto font-mono text-2xs bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded px-1 py-0.5">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* User */}
      <div className="px-4 py-4 border-t border-[var(--color-border)]">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-full bg-[var(--color-forest-600)] flex items-center justify-center flex-shrink-0 text-white text-xs font-semibold">
            {user?.name?.charAt(0) ?? 'E'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-[var(--color-text)] truncate">
              {user?.name ?? 'EcoSphere User'}
            </p>
            <Badge size="sm" variant="info" className="mt-0.5">
              {user?.role ?? 'citizen'}
            </Badge>
          </div>
          <button
            onClick={handleLogout}
            className="text-[var(--color-text-subtle)] hover:text-[var(--color-danger)] transition-colors flex-shrink-0"
            title="Sign out"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}

import type { LucideIcon } from 'lucide-react';

function SidebarNavItem({
  to, icon: Icon, label, description, badge
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  description?: string;
  badge?: string;
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-2.5 px-2 py-2 rounded-[var(--radius-md)] transition-colors relative',
          isActive
            ? 'bg-[var(--color-primary)] text-white'
            : 'text-[var(--color-text-muted)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text)]',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon size={14} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium leading-tight">{label}</p>
            {description && (
              <p className={cn('text-2xs leading-tight mt-0.5', isActive ? 'text-white/70' : 'text-[var(--color-text-subtle)]')}>
                {description}
              </p>
            )}
          </div>
          {badge && (
            <span className={cn(
              'text-2xs font-mono px-1 py-0.5 rounded',
              isActive ? 'bg-white/20 text-white' : 'bg-[var(--color-accent)] text-white'
            )}>
              {badge}
            </span>
          )}
          {isActive && (
            <motion.div
              layoutId="nav-indicator"
              className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 bg-white rounded-full"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <ChevronRight
            size={12}
            className={cn('opacity-0 group-hover:opacity-100 transition-opacity', isActive && 'opacity-0')}
          />
        </>
      )}
    </NavLink>
  );
}
