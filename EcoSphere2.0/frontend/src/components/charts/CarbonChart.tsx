import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Cell
} from 'recharts';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { formatCO2e } from '@/lib/utils';

interface SectorEmission {
  sector: string;
  emissions_tco2e: number;
  year: number;
  country: string;
}

export function CarbonChart({ country = 'IND' }: { country?: string }) {
  const { data, isLoading } = useQuery<SectorEmission[]>({
    queryKey: ['carbon-sectors', country],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/carbon/sectors', {
        params: { country, limit: 10 },
      });
      return res.data;
    },
    staleTime: 1000 * 60 * 60, // 1 hour — Climate TRACE data is not real-time
  });

  const chartData = (data ?? [])
    .sort((a, b) => b.emissions_tco2e - a.emissions_tco2e)
    .slice(0, 8)
    .map((d) => ({
      sector: d.sector.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      value: Math.round(d.emissions_tco2e / 1_000_000), // MtCO2e
      raw: d.emissions_tco2e,
    }));

  const COLORS = ['#C05621', '#D97706', '#CA8A04', '#4E9080', '#2E6B9E', '#547872', '#6B4E8A', '#3B7A8A'];

  if (isLoading) return <div className="skeleton h-52 w-full rounded" />;

  return (
    <div className="space-y-2">
      <p className="text-xs text-[var(--color-text-subtle)]">
        Source: Climate TRACE · {data?.[0]?.year ?? '2022'} emissions
        · Data is annual estimates, not live telemetry
      </p>
      <div className="h-52">
        {chartData.length === 0 ? (
          <div className="flex items-center justify-center h-full text-sm text-[var(--color-text-subtle)]">
            No sector emissions data available for {country}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{ top: 0, right: 60, left: 80, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis
                type="number"
                tick={{ fontSize: 10, fill: 'var(--color-text-subtle)', fontFamily: 'IBM Plex Mono' }}
                tickLine={false}
                axisLine={false}
                unit=" Mt"
              />
              <YAxis
                type="category"
                dataKey="sector"
                tick={{ fontSize: 10, fill: 'var(--color-text-muted)', fontFamily: 'IBM Plex Sans' }}
                tickLine={false}
                axisLine={false}
                width={80}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload as { sector: string; raw: number };
                  return (
                    <div className="bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-[var(--radius-md)] p-3 shadow-[var(--shadow-elevated)] text-xs">
                      <p className="font-medium text-[var(--color-text)] mb-1">{d.sector}</p>
                      <p className="font-mono text-[var(--color-text-muted)]">{formatCO2e(d.raw)}</p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="value" radius={[0, 3, 3, 0]}>
                {chartData.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} fillOpacity={0.85} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
