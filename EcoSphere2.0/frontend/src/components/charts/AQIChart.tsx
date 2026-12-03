import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceLine, Legend
} from 'recharts';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { formatTime } from '@/lib/utils';
import { Badge, aqiToCategory, aqiCategoryLabel } from '@/components/ui/Badge';

interface AQIDataPoint {
  timestamp: string;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
}

interface AQIChartProps {
  lat?: number;
  lon?: number;
  city?: string;
}

const WHO_PM25_24H = 15; // µg/m³

export function AQIChart({ lat = 18.5204, lon = 73.8567, city = 'Pune' }: AQIChartProps) {
  const { data, isLoading, error } = useQuery<AQIDataPoint[]>({
    queryKey: ['aqi-history', lat, lon],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/aqi/history', {
        params: { lat, lon, hours: 48 },
      });
      return res.data;
    },
    refetchInterval: 30_000,
  });

  const latest = data?.[data.length - 1];
  const latestAQI = latest ? Math.round(latest.pm25 * 2.5) : null; // simplified AQI estimate
  const aqiCat = latestAQI ? aqiToCategory(latestAQI) : null;

  const chartData = (data ?? []).map((d) => ({
    ...d,
    time: formatTime(d.timestamp),
    who_limit: WHO_PM25_24H,
  }));

  if (isLoading) return <AQIChartSkeleton />;
  if (error) return (
    <div className="flex items-center justify-center h-48 text-sm text-[var(--color-text-subtle)]">
      Failed to load AQI data — check API connectivity
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Current values row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {latest && (
            <>
              <div>
                <span className="text-2xl font-display font-semibold text-[var(--color-text)]">
                  {latest.pm25.toFixed(1)}
                </span>
                <span className="text-sm text-[var(--color-text-subtle)] font-mono ml-1">µg/m³</span>
              </div>
              <span className="text-[var(--color-border)]">·</span>
              <span className="text-sm text-[var(--color-text-muted)]">PM2.5</span>
            </>
          )}
        </div>
        {aqiCat && (
          <Badge aqiCategory={aqiCat} dot size="sm">
            {aqiCategoryLabel(aqiCat)}
          </Badge>
        )}
      </div>

      {/* Chart */}
      <div className="h-48">
        {chartData.length === 0 ? (
          <div className="flex items-center justify-center h-full text-sm text-[var(--color-text-subtle)]">
            No PM2.5 data for {city} in the last 48 hours
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="pm25Gradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#C05621" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#C05621" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="no2Gradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2E6B9E" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#2E6B9E" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                dataKey="time"
                tick={{ fontSize: 10, fill: 'var(--color-text-subtle)', fontFamily: 'IBM Plex Mono' }}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 10, fill: 'var(--color-text-subtle)', fontFamily: 'IBM Plex Mono' }}
                tickLine={false}
                axisLine={false}
                unit=" µg/m³"
                width={60}
              />
              <Tooltip
                content={<AQITooltip />}
              />
              <ReferenceLine
                y={WHO_PM25_24H}
                stroke="#D97706"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                label={{ value: 'WHO guideline 15 µg/m³', position: 'right', fontSize: 9, fill: '#D97706' }}
              />
              <Area
                type="monotone"
                dataKey="pm25"
                name="PM2.5"
                stroke="#C05621"
                strokeWidth={2}
                fill="url(#pm25Gradient)"
                dot={false}
                activeDot={{ r: 4, fill: '#C05621' }}
              />
              <Area
                type="monotone"
                dataKey="no2"
                name="NO₂"
                stroke="#2E6B9E"
                strokeWidth={1.5}
                fill="url(#no2Gradient)"
                dot={false}
                activeDot={{ r: 3, fill: '#2E6B9E' }}
              />
              <Legend
                wrapperStyle={{ fontSize: '11px', fontFamily: 'IBM Plex Sans', paddingTop: '8px' }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

function AQITooltip({ active, payload, label }: Record<string, unknown>) {
  if (!active || !payload || !(payload as unknown[]).length) return null;
  const data = payload as Array<{ name: string; value: number; color: string }>;
  return (
    <div className="bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-[var(--radius-md)] p-3 shadow-[var(--shadow-elevated)] text-xs">
      <p className="font-medium text-[var(--color-text-muted)] mb-1.5 font-mono">{String(label)}</p>
      {data.map((entry) => (
        <div key={entry.name} className="flex items-center gap-2 justify-between">
          <span style={{ color: entry.color }} className="font-medium">{entry.name}</span>
          <span className="font-mono text-[var(--color-text)]">{entry.value.toFixed(1)} µg/m³</span>
        </div>
      ))}
    </div>
  );
}

function AQIChartSkeleton() {
  return (
    <div className="space-y-3">
      <div className="skeleton h-6 w-32 rounded" />
      <div className="skeleton h-48 w-full rounded" />
    </div>
  );
}
