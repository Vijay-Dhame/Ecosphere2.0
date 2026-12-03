import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertTriangle, Bell, Filter, CheckCircle, Clock, MapPin } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/Card';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { relativeTime, formatPollutant } from '@/lib/utils';
import api from '@/lib/api';

interface Alert {
  id: string;
  pollutant: string;
  station: string;
  city: string;
  value: number;
  unit: string;
  threshold: number;
  threshold_source: string;
  severity: 'warning' | 'danger' | 'critical';
  started_at: string;
  resolved_at: string | null;
  description: string;
}

const severityMap: Record<string, BadgeVariant> = {
  warning: 'warning',
  danger: 'danger',
  critical: 'critical',
};

const alertColumns: ColumnDef<Alert>[] = [
  {
    key: 'severity',
    header: 'Severity',
    width: '100px',
    render: (v) => (
      <Badge variant={severityMap[v as string] ?? 'default'} dot size="sm">
        {v as string}
      </Badge>
    ),
  },
  { key: 'pollutant', header: 'Pollutant', sortable: true, width: '80px', render: (v) => <span className="font-mono text-sm">{v as string}</span> },
  { key: 'station', header: 'Station', sortable: true, width: '130px' },
  { key: 'city', header: 'City', sortable: true, width: '80px' },
  {
    key: 'value',
    header: 'Measured',
    align: 'right',
    sortable: true,
    render: (v, row) => (
      <span className="font-mono text-[var(--color-danger)] font-medium">
        {(v as number).toFixed(1)} {(row as Alert).unit}
      </span>
    ),
  },
  {
    key: 'threshold',
    header: 'Threshold',
    align: 'right',
    render: (v, row) => (
      <span className="font-mono text-[var(--color-text-muted)]">
        {(v as number).toFixed(1)} {(row as Alert).unit}
      </span>
    ),
  },
  {
    key: 'threshold_source',
    header: 'Guideline',
    render: (v) => <Badge variant="outline" size="sm">{v as string}</Badge>,
  },
  {
    key: 'started_at',
    header: 'Started',
    sortable: true,
    render: (v) => <span className="font-mono text-xs">{relativeTime(v as string)}</span>,
  },
  {
    key: 'resolved_at',
    header: 'Status',
    render: (v) =>
      v ? (
        <Badge variant="good" size="sm" dot><CheckCircle size={10} className="mr-0.5" />Resolved</Badge>
      ) : (
        <Badge variant="danger" size="sm" dot><Clock size={10} className="mr-0.5" />Active</Badge>
      ),
  },
];

type FilterSeverity = 'all' | 'warning' | 'danger' | 'critical';

export function AlertsPage() {
  const [filterSeverity, setFilterSeverity] = useState<FilterSeverity>('all');
  const [filterActive, setFilterActive] = useState<boolean | null>(null);

  const { data: alerts, isLoading } = useQuery<Alert[]>({
    queryKey: ['alerts', filterSeverity, filterActive],
    queryFn: () =>
      api
        .get('/api/alerts', {
          params: {
            severity: filterSeverity !== 'all' ? filterSeverity : undefined,
            active_only: filterActive ?? undefined,
            limit: 200,
          },
        })
        .then((r) => r.data),
    refetchInterval: 60_000,
  });

  const activeAlerts = (alerts ?? []).filter((a) => !a.resolved_at);
  const criticalCount = activeAlerts.filter((a) => a.severity === 'critical').length;
  const dangerCount = activeAlerts.filter((a) => a.severity === 'danger').length;

  const filtered = (alerts ?? []).filter((a) => {
    if (filterSeverity !== 'all' && a.severity !== filterSeverity) return false;
    if (filterActive === true && a.resolved_at !== null) return false;
    if (filterActive === false && a.resolved_at === null) return false;
    return true;
  });

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-6 py-5">
        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="font-display text-3xl font-medium text-[var(--color-text)]">
              Alerts
            </h1>
            <p className="text-sm text-[var(--color-text-muted)] mt-1">
              Threshold exceedances across all monitored pollutants and stations
            </p>
          </div>
          <div className="flex items-center gap-2">
            {criticalCount > 0 && (
              <Badge variant="critical" dot>
                {criticalCount} critical
              </Badge>
            )}
            {dangerCount > 0 && (
              <Badge variant="danger" dot>
                {dangerCount} danger
              </Badge>
            )}
          </div>
        </div>

        {/* Summary stats */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-3 gap-3 mb-5"
        >
          {[
            { label: 'Active alerts', value: activeAlerts.length, icon: Bell, color: 'text-[var(--color-danger)]' },
            { label: 'Critical', value: criticalCount, icon: AlertTriangle, color: 'text-[#6B4E8A]' },
            { label: 'Stations affected', value: new Set(activeAlerts.map((a) => a.station)).size, icon: MapPin, color: 'text-[var(--color-warning)]' },
          ].map((stat) => (
            <Card key={stat.label} animate>
              <div className="p-4 flex items-center gap-3">
                <stat.icon size={20} className={stat.color} />
                <div>
                  <p className="text-2xl font-display font-semibold text-[var(--color-text)]">{stat.value}</p>
                  <p className="text-xs text-[var(--color-text-muted)]">{stat.label}</p>
                </div>
              </div>
            </Card>
          ))}
        </motion.div>

        {/* Active critical alerts — inline feed */}
        {criticalCount > 0 && (
          <div className="mb-5 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-subtle)]">
              Critical — immediate action required
            </p>
            {activeAlerts
              .filter((a) => a.severity === 'critical')
              .map((a) => (
                <motion.div
                  key={a.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex items-start gap-3 bg-[#FFF1EE] dark:bg-[#3D1209] border border-[#FFBDB0] dark:border-[#5A1F10] rounded-lg px-4 py-3"
                >
                  <AlertTriangle size={14} className="text-[var(--color-danger)] flex-shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[var(--color-danger)]">
                      {a.pollutant} at {a.station} · {a.value.toFixed(1)} {a.unit}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{a.description}</p>
                  </div>
                  <span className="text-xs font-mono text-[var(--color-text-subtle)] flex-shrink-0">
                    {relativeTime(a.started_at)}
                  </span>
                </motion.div>
              ))}
          </div>
        )}

        {/* Filters */}
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <Filter size={12} className="text-[var(--color-text-subtle)]" />
          <span className="text-xs text-[var(--color-text-subtle)]">Filter:</span>
          {(['all', 'warning', 'danger', 'critical'] as FilterSeverity[]).map((s) => (
            <button
              key={s}
              onClick={() => setFilterSeverity(s)}
              className={`text-xs px-2.5 py-1 rounded border transition-colors capitalize ${
                filterSeverity === s
                  ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)]'
                  : 'bg-[var(--color-bg-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:bg-[var(--color-bg-subtle)]'
              }`}
            >
              {s}
            </button>
          ))}
          <span className="text-[var(--color-border)] mx-1">·</span>
          {[
            { label: 'All', value: null },
            { label: 'Active only', value: true },
            { label: 'Resolved', value: false },
          ].map((f) => (
            <button
              key={String(f.label)}
              onClick={() => setFilterActive(f.value)}
              className={`text-xs px-2.5 py-1 rounded border transition-colors ${
                filterActive === f.value
                  ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)]'
                  : 'bg-[var(--color-bg-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:bg-[var(--color-bg-subtle)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Full table */}
        <Card
          header={
            <CardHeader
              title="All Alerts"
              subtitle={`WHO · CPCB · EPA thresholds · ${filtered.length} records`}
              icon={<Bell size={14} />}
            />
          }
        >
          <div className="p-4 pt-3">
            <DataTable
              columns={alertColumns as unknown as ColumnDef<Record<string, unknown>>[]}
              data={filtered as unknown as Record<string, unknown>[]}
              loading={isLoading}
              emptyMessage={
                filterActive === true
                  ? `No active pollution alerts for Pune in the last 7 days`
                  : 'No alerts match the selected filters'
              }
              emptyDescription={
                filterActive === true
                  ? 'All monitored pollutants are currently within guideline thresholds.'
                  : 'Try adjusting the severity or status filters.'
              }
              showRowCount
              maxHeight="500px"
              rowKey={(r) => (r as unknown as Alert).id}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
