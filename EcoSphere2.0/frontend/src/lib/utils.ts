import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merges Tailwind classes safely (clsx + tailwind-merge) */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a number with SI prefix (e.g. 1200 → "1.2K") */
export function formatSI(value: number, decimals = 1): string {
  if (Math.abs(value) >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(decimals)}B`;
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(decimals)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(decimals)}K`;
  return value.toFixed(decimals);
}

/** Format ISO timestamp → locale date string */
export function formatDate(iso: string, opts?: Intl.DateTimeFormatOptions): string {
  try {
    const options = opts && Object.keys(opts).length > 0 ? opts : { dateStyle: 'medium' as const };
    return new Intl.DateTimeFormat('en-IN', options).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Format ISO timestamp → "HH:MM" */
export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

/** Format µg/m³ values */
export function formatPollutant(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)} µg/m³`;
}

/** Format ppm values */
export function formatPPM(value: number, decimals = 2): string {
  return `${value.toFixed(decimals)} ppm`;
}

/** Format tCO2e values */
export function formatCO2e(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} MtCO₂e`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} ktCO₂e`;
  return `${value.toFixed(0)} tCO₂e`;
}

/** Format temperature */
export function formatTemp(celsius: number): string {
  return `${celsius.toFixed(1)}°C`;
}

/** Get relative time (e.g. "3 minutes ago") */
export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/** Clamp a number between min and max */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Generate a color for a data series (earth palette) */
const VIZ_COLORS = [
  '#4E9080', '#2E6B9E', '#D97706', '#C05621', '#2D6A5C',
  '#547872', '#CA8A04', '#C73010', '#3B7A8A', '#6B4E8A',
];
export function vizColor(index: number): string {
  return VIZ_COLORS[index % VIZ_COLORS.length];
}

/** Debounce a function */
export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number,
): (...args: Parameters<T>) => void {
  let timer: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
