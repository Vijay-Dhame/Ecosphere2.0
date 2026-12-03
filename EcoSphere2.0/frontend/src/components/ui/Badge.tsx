import React from 'react';
import { cn } from '@/lib/utils';

export type BadgeVariant =
  | 'default'
  | 'good'
  | 'warning'
  | 'danger'
  | 'info'
  | 'critical'
  | 'outline';

export type AQICategory =
  | 'good'
  | 'moderate'
  | 'unhealthy-sensitive'
  | 'unhealthy'
  | 'very-unhealthy'
  | 'hazardous';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: 'sm' | 'md' | 'lg';
  dot?: boolean;
  /** AQI-specific coloring (WHO / EPA scale) */
  aqiCategory?: AQICategory;
}

const variantStyles: Record<BadgeVariant, string> = {
  default:
    'bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] border border-[var(--color-border)]',
  good:
    'bg-[#EBF5F1] text-[#1A5C48] border border-[#B8DFCF] dark:bg-[#1A3B30] dark:text-[#74A898] dark:border-[#2A5544]',
  warning:
    'bg-[#FFF8EB] text-[#B45309] border border-[#FDD98A] dark:bg-[#3D2A00] dark:text-[#FBB838] dark:border-[#5A3F00]',
  danger:
    'bg-[#FFF1EE] text-[#A0260E] border border-[#FFBDB0] dark:bg-[#3D1209] dark:text-[#FF8A75] dark:border-[#5A1F10]',
  info:
    'bg-[#EBF1F5] text-[#1A4A6C] border border-[#B8D5E8] dark:bg-[#0F2A3D] dark:text-[#74A8C8] dark:border-[#1A4060]',
  critical:
    'bg-[#2A0A1A] text-[#FF8A75] border border-[#6B1A30] font-semibold',
  outline:
    'bg-transparent text-[var(--color-text-muted)] border border-[var(--color-border)]',
};

const aqiStyles: Record<AQICategory, string> = {
  good: variantStyles.good,
  moderate: 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A] dark:bg-[#2D2000] dark:text-[#FBB838] dark:border-[#4A3500]',
  'unhealthy-sensitive': variantStyles.warning,
  unhealthy: 'bg-[#FFF1E8] text-[#9A3412] border border-[#FDBA74] dark:bg-[#3D1800] dark:text-[#FB923C] dark:border-[#5A2800]',
  'very-unhealthy': variantStyles.danger,
  hazardous: variantStyles.critical,
};

const sizeStyles = {
  sm: 'text-2xs px-1.5 py-0.5 gap-1',
  md: 'text-xs px-2 py-0.5 gap-1.5',
  lg: 'text-sm px-2.5 py-1 gap-2',
};

/** Badge component — used for AQI levels, alert severity, agent status, data source labels. */
export function Badge({
  variant = 'default',
  size = 'md',
  dot = false,
  aqiCategory,
  className,
  children,
  ...props
}: BadgeProps) {
  const styles = aqiCategory ? aqiStyles[aqiCategory] : variantStyles[variant];

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full font-medium border',
        styles,
        sizeStyles[size],
        className,
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn(
            'w-1.5 h-1.5 rounded-full flex-shrink-0',
            aqiCategory
              ? getAQIDotColor(aqiCategory)
              : getDotColor(variant),
          )}
        />
      )}
      {children}
    </span>
  );
}

function getDotColor(variant: BadgeVariant): string {
  const map: Record<BadgeVariant, string> = {
    default: 'bg-[var(--color-text-subtle)]',
    good: 'bg-[#2D6A5C]',
    warning: 'bg-[#D97706]',
    danger: 'bg-[#C73010]',
    info: 'bg-[#2E6B9E]',
    critical: 'bg-[#FF8A75]',
    outline: 'bg-[var(--color-text-subtle)]',
  };
  return map[variant];
}

function getAQIDotColor(cat: AQICategory): string {
  const map: Record<AQICategory, string> = {
    good: 'bg-[#2D6A5C]',
    moderate: 'bg-[#CA8A04]',
    'unhealthy-sensitive': 'bg-[#D97706]',
    unhealthy: 'bg-[#C05621]',
    'very-unhealthy': 'bg-[#C73010]',
    hazardous: 'bg-[#6B4E8A]',
  };
  return map[cat];
}

/** Map a raw AQI number (US EPA) to a category */
export function aqiToCategory(aqi: number): AQICategory {
  if (aqi <= 50) return 'good';
  if (aqi <= 100) return 'moderate';
  if (aqi <= 150) return 'unhealthy-sensitive';
  if (aqi <= 200) return 'unhealthy';
  if (aqi <= 300) return 'very-unhealthy';
  return 'hazardous';
}

/** Map AQI category to WHO-aligned label */
export function aqiCategoryLabel(cat: AQICategory): string {
  const labels: Record<AQICategory, string> = {
    good: 'Good',
    moderate: 'Moderate',
    'unhealthy-sensitive': 'Unhealthy (Sensitive Groups)',
    unhealthy: 'Unhealthy',
    'very-unhealthy': 'Very Unhealthy',
    hazardous: 'Hazardous',
  };
  return labels[cat];
}

/** Map PM2.5 µg/m³ to WHO guideline severity */
export function pm25ToSeverity(pm25: number): BadgeVariant {
  if (pm25 <= 5) return 'good';    // WHO 24h guideline: 15 µg/m³, annual: 5
  if (pm25 <= 15) return 'good';
  if (pm25 <= 35) return 'warning';
  if (pm25 <= 55) return 'danger';
  return 'critical';
}
