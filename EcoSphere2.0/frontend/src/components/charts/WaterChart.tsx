import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceLine
} from 'recharts';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { formatDate } from '@/lib/utils';

interface WaterPoint {
  timestamp: string;
  discharge_m3s: number;
  temperature_c?: number;
  dissolved_oxygen?: number;
  site_name?: string;
}

export function WaterChart({ siteId = '03218500' }: { siteId?: string }) {
  const { data, isLoading } = useQuery<WaterPoint[]>({
    queryKey: ['water-history', siteId],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/water/history', {
        params: { site_id: siteId, days: 14 },
      });
      return res.data;
    },
    refetchInterval: 15 * 60 * 1000, // 15 min
  });

  const chartData = (data ?? []).map((d) => ({
    ...d,
    date: formatDate(d.timestamp, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
  }));

  const latest = data?.[data.length - 1];
  const siteName = latest?.site_name ?? `USGS Site ${siteId}`;

  if (isLoading) return <div className="skeleton h-52 w-full rounded" />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          {latest && (
            <div className="flex items-center gap-2">
              <span className="text-2xl font-display font-semibold text-[var(--color-text)]">
                {latest.discharge_m3s.toFixed(1)}
              </span>
              <span className="text-sm text-[var(--color-text-subtle)] font-mono">m³/s</span>
              <span className="text-xs text-[var(--color-text-muted)]">discharge</span>
            </div>
          )}
          <p className="text-xs text-[var(--color-text-subtle)] mt-0.5">{siteName}</p>
        </div>
        {latest?.temperature_c !== undefined && (
          <div className="text-right">
            <p className="text-sm font-mono text-[var(--color-text)]">{latest.temperature_c.toFixed(1)}°C</p>
            <p className="text-xs text-[var(--color-text-subtle)]">water temp</p>
          </div>
        )}
      </div>

      <div className="h-44">
        {chartData.length === 0 ? (
          <div className="flex items-center justify-center h-full text-sm text-[var(--color-text-subtle)]">
            No USGS gauge data for site {siteId} in the last 14 days
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 10, fill: 'var(--color-text-subtle)', fontFamily: 'IBM Plex Mono' }}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 10, fill: 'var(--color-text-subtle)', fontFamily: 'IBM Plex Mono' }}
                tickLine={false}
                axisLine={false}
                unit=" m³/s"
                width={55}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  return (
                    <div className="bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-[var(--radius-md)] p-3 shadow-[var(--shadow-elevated)] text-xs">
                      <p className="font-medium text-[var(--color-text-muted)] mb-1 font-mono">{String(label)}</p>
                      {payload.map((e) => (
                        <div key={String(e.name)} className="flex items-center gap-2 justify-between">
                          <span style={{ color: String(e.color) }}>{String(e.name)}</span>
                          <span className="font-mono text-[var(--color-text)]">{Number(e.value).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="discharge_m3s"
                name="Discharge (m³/s)"
                stroke="#2D6A5C"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
              {chartData.some((d) => d.temperature_c !== undefined) && (
                <Line
                  type="monotone"
                  dataKey="temperature_c"
                  name="Water Temp (°C)"
                  stroke="#2E6B9E"
                  strokeWidth={1.5}
                  dot={false}
                  activeDot={{ r: 3 }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      <p className="text-2xs text-[var(--color-text-subtle)]">
        Source: USGS Water Services — Real-time gauge data
      </p>
    </div>
  );
}
