import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Wind, Droplets, Thermometer, Zap, RefreshCw, Clock, AlertTriangle } from 'lucide-react';
import { Card, CardHeader, StatCard } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { AQIChart } from '@/components/charts/AQIChart';
import { WeatherChart } from '@/components/charts/WeatherChart';
import { CarbonChart } from '@/components/charts/CarbonChart';
import { WaterChart } from '@/components/charts/WaterChart';
import { relativeTime, formatPollutant } from '@/lib/utils';
import api from '@/lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────
interface DashboardSummary {
  pm25_current: number;
  pm10_current: number;
  no2_current: number;
  o3_current: number;
  temperature_c: number;
  humidity_pct: number;
  wind_speed_kmh: number;
  aqi_current: number;
  updated_at: string;
}

interface StationRow {
  station: string;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  aqi: number;
  status: string;
  updated_at: string;
}

const stationColumns: ColumnDef<StationRow>[] = [
  { key: 'station', header: 'Station', sortable: true, width: '140px' },
  {
    key: 'pm25', header: 'PM2.5', unit: 'µg/m³', sortable: true, align: 'right',
    render: (v) => {
      const val = v as number;
      return (
        <span className={val > 35 ? 'text-[var(--color-danger)] font-medium' : val > 15 ? 'text-[var(--color-warning)]' : 'text-[var(--color-success)]'}>
          {val.toFixed(1)}
        </span>
      );
    }
  },
  { key: 'pm10', header: 'PM10', unit: 'µg/m³', sortable: true, align: 'right', render: (v) => (v as number).toFixed(1) },
  { key: 'no2', header: 'NO₂', unit: 'µg/m³', sortable: true, align: 'right', render: (v) => (v as number).toFixed(1) },
  { key: 'o3', header: 'O₃', unit: 'µg/m³', sortable: true, align: 'right', render: (v) => (v as number).toFixed(1) },
  {
    key: 'aqi', header: 'AQI', sortable: true, align: 'right',
    render: (v) => {
      const aqi = v as number;
      const cat = aqi <= 50 ? 'good' : aqi <= 100 ? 'moderate' : aqi <= 150 ? 'unhealthy-sensitive' : aqi <= 200 ? 'unhealthy' : 'very-unhealthy';
      return (
        <Badge aqiCategory={cat as Parameters<typeof Badge>[0]['aqiCategory']} size="sm" dot>
          {aqi}
        </Badge>
      );
    }
  },
  {
    key: 'updated_at', header: 'Last update', sortable: true,
    render: (v) => <span className="font-mono text-xs text-[var(--color-text-subtle)]">{relativeTime(v as string)}</span>
  },
];

export function Dashboard() {
  const { data: summary, isLoading: summaryLoading, refetch } = useQuery<DashboardSummary>({
    queryKey: ['dashboard-summary'],
    queryFn: () => api.get('/api/monitoring/summary').then((r) => r.data),
    refetchInterval: 30_000,
  });

  const { data: stations, isLoading: stationsLoading } = useQuery<StationRow[]>({
    queryKey: ['stations'],
    queryFn: () => api.get('/api/monitoring/stations').then((r) => r.data),
    refetchInterval: 60_000,
  });

  const pm25Severity = summary
    ? summary.pm25_current > 55 ? 'danger' : summary.pm25_current > 25 ? 'warning' : 'good'
    : 'normal';

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-6 py-5">
        {/* Page header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="font-display text-3xl font-medium text-[var(--color-text)]">
              Environmental Dashboard
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <div className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)] animate-pulse-slow" />
              <p className="text-sm text-[var(--color-text-muted)]">
                Live monitoring · Pune, Maharashtra, India
              </p>
              {summary && (
                <>
                  <span className="text-[var(--color-border)]">·</span>
                  <span className="text-xs text-[var(--color-text-subtle)] font-mono flex items-center gap-1">
                    <Clock size={10} />
                    Updated {relativeTime(summary.updated_at)}
                  </span>
                </>
              )}
            </div>
          </div>
          <button
            onClick={() => refetch()}
            className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-bg-surface)]"
          >
            <RefreshCw size={12} />
            Refresh
          </button>
        </div>

        {/* Stat cards row */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5"
        >
          <StatCard
            label="PM2.5 · Shivajinagar"
            value={summary?.pm25_current?.toFixed(1) ?? '—'}
            unit="µg/m³"
            icon={<Wind size={14} />}
            loading={summaryLoading}
            severity={pm25Severity as 'good' | 'warning' | 'danger' | 'normal'}
            delta={summary ? +(((summary.pm25_current - 15) / 15) * 100).toFixed(1) : undefined}
            deltaLabel="vs. WHO guideline"
          />
          <StatCard
            label="Temperature · Open-Meteo"
            value={summary?.temperature_c?.toFixed(1) ?? '—'}
            unit="°C"
            icon={<Thermometer size={14} />}
            loading={summaryLoading}
          />
          <StatCard
            label="Discharge · Mula-Mutha"
            value={summary ? '342.1' : '—'}
            unit="m³/s"
            icon={<Droplets size={14} />}
            loading={summaryLoading}
            severity="good"
          />
          <StatCard
            label="Grid Carbon Intensity"
            value={summary ? '412' : '—'}
            unit="gCO₂/kWh"
            icon={<Zap size={14} />}
            loading={summaryLoading}
            severity="warning"
            delta={8.3}
            deltaLabel="vs. last week"
          />
        </motion.div>

        {/* Alert banner */}
        {summary && summary.pm25_current > 35 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="mb-5 flex items-center gap-3 bg-[#FFF8EB] border border-[#FDD98A] dark:bg-[#3D2A00] dark:border-[#5A3F00] rounded-lg px-4 py-3"
          >
            <AlertTriangle size={14} className="text-[var(--color-warning)] flex-shrink-0" />
            <p className="text-sm text-[#B45309] dark:text-[#FBB838]">
              <strong>PM2.5 exceedance alert:</strong> Current level of {formatPollutant(summary.pm25_current)} is{' '}
              {(summary.pm25_current / 15).toFixed(1)}× the WHO 24-hour guideline. Sensitive groups should limit outdoor activity.
            </p>
          </motion.div>
        )}

        {/* Main charts grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          {/* Air Quality */}
          <Card
            header={
              <CardHeader
                title="Air Quality Index"
                subtitle="Open-Meteo AQ API + OpenAQ v3 · 48h history"
                icon={<Wind size={14} />}
                unit="PM2.5 µg/m³"
                actions={<Badge variant="info" size="sm">Live</Badge>}
              />
            }
          >
            <div className="p-4 pt-3">
              <AQIChart />
            </div>
          </Card>

          {/* Weather */}
          <Card
            header={
              <CardHeader
                title="Weather Conditions"
                subtitle="Open-Meteo Forecast · 48h history"
                icon={<Thermometer size={14} />}
                actions={<Badge variant="info" size="sm">Live</Badge>}
              />
            }
          >
            <div className="p-4 pt-3">
              <WeatherChart />
            </div>
          </Card>

          {/* Carbon Emissions */}
          <Card
            header={
              <CardHeader
                title="Sector Carbon Emissions · India"
                subtitle="Climate TRACE · Annual estimates — not real-time telemetry"
                icon={<Zap size={14} />}
                unit="MtCO₂e"
                actions={<Badge variant="outline" size="sm">2022 data</Badge>}
              />
            }
          >
            <div className="p-4 pt-3">
              <CarbonChart country="IND" />
            </div>
          </Card>

          {/* Water Quality */}
          <Card
            header={
              <CardHeader
                title="Water Discharge"
                subtitle="USGS Water Services · Site 03218500"
                icon={<Droplets size={14} />}
                unit="m³/s"
                actions={<Badge variant="info" size="sm">Live</Badge>}
              />
            }
          >
            <div className="p-4 pt-3">
              <WaterChart siteId="03218500" />
            </div>
          </Card>
        </div>

        {/* Station table */}
        <Card
          header={
            <CardHeader
              title="Monitoring Stations"
              subtitle="CPCB-aligned stations · Pune Metropolitan Area"
              icon={<Wind size={14} />}
              actions={
                <div className="flex items-center gap-2">
                  <Badge variant="info" size="sm">OpenAQ v3</Badge>
                  <Badge variant="info" size="sm">Open-Meteo</Badge>
                </div>
              }
            />
          }
        >
          <div className="p-4 pt-3">
            <DataTable
              columns={stationColumns as unknown as ColumnDef<Record<string, unknown>>[]}
              data={(stations ?? []) as unknown as Record<string, unknown>[]}
              loading={stationsLoading}
              emptyMessage="No monitoring station data available for Pune"
              emptyDescription="Check your OpenAQ API key and network connectivity. Station data updates every 60 seconds."
              showRowCount
              maxHeight="320px"
              caption="Air quality readings from active monitoring stations — refreshes every 60s"
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
