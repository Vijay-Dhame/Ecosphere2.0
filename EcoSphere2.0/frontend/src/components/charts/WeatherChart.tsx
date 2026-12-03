import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend
} from 'recharts';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { formatTime } from '@/lib/utils';

interface WeatherPoint {
  timestamp: string;
  temperature_2m: number;
  precipitation: number;
  wind_speed_10m: number;
  relative_humidity_2m: number;
}

export function WeatherChart({ lat = 18.5204, lon = 73.8567 }: { lat?: number; lon?: number }) {
  const { data, isLoading } = useQuery<WeatherPoint[]>({
    queryKey: ['weather-history', lat, lon],
    queryFn: async () => {
      const res = await api.get('/api/monitoring/weather/history', {
        params: { lat, lon, hours: 48 },
      });
      return res.data;
    },
    refetchInterval: 60_000,
  });

  const chartData = (data ?? []).map((d) => ({
    ...d,
    time: formatTime(d.timestamp),
  }));

  const latest = data?.[data.length - 1];

  if (isLoading) return <div className="skeleton h-52 w-full rounded" />;

  return (
    <div className="space-y-3">
      {latest && (
        <div className="flex items-center gap-4 flex-wrap text-sm">
          <div>
            <span className="text-2xl font-display font-semibold text-[var(--color-text)]">
              {latest.temperature_2m.toFixed(1)}
            </span>
            <span className="text-sm text-[var(--color-text-subtle)] font-mono ml-1">°C</span>
          </div>
          <div className="text-[var(--color-text-muted)]">
            RH: <span className="font-mono">{latest.relative_humidity_2m.toFixed(0)}%</span>
          </div>
          <div className="text-[var(--color-text-muted)]">
            Wind: <span className="font-mono">{latest.wind_speed_10m.toFixed(1)} km/h</span>
          </div>
        </div>
      )}
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="time"
              tick={{ fontSize: 10, fill: 'var(--color-text-subtle)', fontFamily: 'IBM Plex Mono' }}
              tickLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              yAxisId="temp"
              tick={{ fontSize: 10, fill: 'var(--color-text-subtle)', fontFamily: 'IBM Plex Mono' }}
              tickLine={false}
              axisLine={false}
              unit="°C"
              width={40}
            />
            <YAxis
              yAxisId="precip"
              orientation="right"
              tick={{ fontSize: 10, fill: 'var(--color-text-subtle)', fontFamily: 'IBM Plex Mono' }}
              tickLine={false}
              axisLine={false}
              unit=" mm"
              width={45}
            />
            <Tooltip content={<WeatherTooltip />} />
            <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'IBM Plex Sans', paddingTop: '8px' }} />
            <Line yAxisId="temp" type="monotone" dataKey="temperature_2m" name="Temp (°C)" stroke="#C05621" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            <Line yAxisId="precip" type="monotone" dataKey="precipitation" name="Precipitation (mm)" stroke="#2E6B9E" strokeWidth={1.5} dot={false} activeDot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function WeatherTooltip({ active, payload, label }: Record<string, unknown>) {
  if (!active || !payload || !(payload as unknown[]).length) return null;
  const data = payload as Array<{ name: string; value: number; color: string }>;
  return (
    <div className="bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-[var(--radius-md)] p-3 shadow-[var(--shadow-elevated)] text-xs">
      <p className="font-medium text-[var(--color-text-muted)] mb-1.5 font-mono">{String(label)}</p>
      {data.map((entry) => (
        <div key={entry.name} className="flex items-center gap-2 justify-between">
          <span style={{ color: entry.color }}>{entry.name}</span>
          <span className="font-mono text-[var(--color-text)]">{entry.value.toFixed(1)}</span>
        </div>
      ))}
    </div>
  );
}
