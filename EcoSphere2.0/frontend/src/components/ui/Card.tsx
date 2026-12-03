import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'elevated' | 'outlined' | 'ghost';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  loading?: boolean;
  /** Optional header content rendered above the card body */
  header?: React.ReactNode;
  /** Optional footer content */
  footer?: React.ReactNode;
  /** Whether to animate on mount */
  animate?: boolean;
}

const paddingMap = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-6',
};

const variantMap = {
  default: 'bg-[var(--color-bg-surface)] border border-[var(--color-border)] shadow-[var(--shadow-card)]',
  elevated: 'bg-[var(--color-bg-surface)] border border-[var(--color-border)] shadow-[var(--shadow-elevated)]',
  outlined: 'bg-transparent border border-[var(--color-border)]',
  ghost: 'bg-transparent',
};

/** Core card component — used throughout the dashboard for data panels, charts, and info blocks. */
export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  (
    {
      variant = 'default',
      padding = 'md',
      loading = false,
      header,
      footer,
      animate = false,
      className,
      children,
      ...props
    },
    ref,
  ) => {
    const content = (
      <div
        ref={ref}
        className={cn(
          'rounded-[var(--radius-lg)] overflow-hidden',
          variantMap[variant],
          className,
        )}
        {...props}
      >
        {/* Header */}
        {header && (
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between">
            {header}
          </div>
        )}

        {/* Body */}
        {loading ? (
          <CardSkeleton padding={padding} />
        ) : (
          <div className={paddingMap[padding]}>{children}</div>
        )}

        {/* Footer */}
        {footer && (
          <div className="px-4 py-3 border-t border-[var(--color-border)] bg-[var(--color-bg-subtle)]">
            {footer}
          </div>
        )}
      </div>
    );

    if (animate) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        >
          {content}
        </motion.div>
      );
    }

    return content;
  },
);

Card.displayName = 'Card';

/* ── Card Header helper ──────────────────────────────────────────────────── */
interface CardHeaderProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  /** Optional unit label shown after title (e.g. "µg/m³") */
  unit?: string;
}

export function CardHeader({ title, subtitle, icon, actions, unit }: CardHeaderProps) {
  return (
    <div className="flex items-start justify-between w-full gap-2">
      <div className="flex items-center gap-2 min-w-0">
        {icon && (
          <span className="text-[var(--color-primary)] flex-shrink-0">{icon}</span>
        )}
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <h3 className="font-sans text-sm font-semibold text-[var(--color-text)] truncate">
              {title}
            </h3>
            {unit && (
              <span className="text-2xs text-[var(--color-text-subtle)] font-mono">{unit}</span>
            )}
          </div>
          {subtitle && (
            <p className="text-2xs text-[var(--color-text-subtle)] truncate mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex items-center gap-1 flex-shrink-0">{actions}</div>}
    </div>
  );
}

/* ── Skeleton matching card content shape ────────────────────────────────── */
function CardSkeleton({ padding }: { padding: CardProps['padding'] }) {
  return (
    <div className={cn(paddingMap[padding ?? 'md'], 'space-y-3')}>
      <div className="skeleton h-4 w-2/3 rounded" />
      <div className="skeleton h-3 w-full rounded" />
      <div className="skeleton h-3 w-5/6 rounded" />
      <div className="skeleton h-20 w-full rounded mt-4" />
    </div>
  );
}

/* ── Stat card variant — for metric tiles ────────────────────────────────── */
interface StatCardProps {
  label: string;
  value: string | number;
  unit?: string;
  delta?: number;
  deltaLabel?: string;
  icon?: React.ReactNode;
  loading?: boolean;
  severity?: 'normal' | 'warning' | 'danger' | 'good';
}

const severityColors = {
  normal: 'text-[var(--color-text)]',
  good: 'text-[var(--color-success)]',
  warning: 'text-[var(--color-warning)]',
  danger: 'text-[var(--color-danger)]',
};

export function StatCard({
  label,
  value,
  unit,
  delta,
  deltaLabel,
  icon,
  loading = false,
  severity = 'normal',
}: StatCardProps) {
  return (
    <Card animate>
      <div className="p-4">
        <div className="flex items-start justify-between">
          <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide">
            {label}
          </p>
          {icon && <span className="text-[var(--color-text-subtle)]">{icon}</span>}
        </div>

        {loading ? (
          <div className="mt-2 space-y-2">
            <div className="skeleton h-8 w-1/2 rounded" />
            <div className="skeleton h-3 w-1/3 rounded" />
          </div>
        ) : (
          <div className="mt-2">
            <div className="flex items-baseline gap-1">
              <span className={cn('text-3xl font-display font-semibold', severityColors[severity])}>
                {value}
              </span>
              {unit && (
                <span className="text-sm text-[var(--color-text-subtle)] font-mono">{unit}</span>
              )}
            </div>
            {delta !== undefined && (
              <p className="text-xs mt-1 text-[var(--color-text-subtle)]">
                <span
                  className={cn(
                    'font-medium',
                    delta > 0 ? 'text-[var(--color-danger)]' : 'text-[var(--color-success)]',
                  )}
                >
                  {delta > 0 ? '↑' : '↓'} {Math.abs(delta)}%
                </span>{' '}
                {deltaLabel}
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
