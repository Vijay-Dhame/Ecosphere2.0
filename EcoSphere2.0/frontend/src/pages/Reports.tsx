import { useState } from 'react';
import { motion } from 'framer-motion';
import { FileText, Download, Clock, CheckCircle, Loader2, Plus } from 'lucide-react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Card, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { relativeTime, formatDate } from '@/lib/utils';
import api from '@/lib/api';

interface Report {
  id: string;
  title: string;
  report_type: 'air_quality' | 'water_quality' | 'carbon' | 'comprehensive';
  status: 'generating' | 'ready' | 'failed';
  generated_at: string;
  file_size_kb: number;
  city: string;
  period_days: number;
  download_url: string;
}

const REPORT_TYPES = [
  { value: 'air_quality', label: 'Air Quality Report', description: 'PM2.5, PM10, NO₂, O₃ — WHO comparison, station data, trend analysis' },
  { value: 'water_quality', label: 'Water Quality Report', description: 'USGS gauge data, discharge trends, temperature' },
  { value: 'carbon', label: 'Carbon Emissions Report', description: 'Sector-level emissions from Climate TRACE, grid intensity' },
  { value: 'comprehensive', label: 'Comprehensive Report', description: 'All 6 domains — full EcoSphere analysis with AI insights' },
] as const;

export function Reports() {
  const [selectedType, setSelectedType] = useState<Report['report_type']>('comprehensive');
  const [periodDays, setPeriodDays] = useState(30);

  const { data: reports, isLoading, refetch } = useQuery<Report[]>({
    queryKey: ['reports'],
    queryFn: () => api.get('/api/reports').then((r) => r.data),
    refetchInterval: 10_000,
  });

  const generateMutation = useMutation({
    mutationFn: (params: { report_type: string; period_days: number; city: string }) =>
      api.post('/api/reports/generate', params).then((r) => r.data),
    onSuccess: () => {
      toast.success('Report generation started — you\'ll be notified when it\'s ready', {
        duration: 5000,
      });
      refetch();
    },
    onError: () => {
      toast.error('Failed to start report generation');
    },
  });

  const handleGenerate = () => {
    generateMutation.mutate({
      report_type: selectedType,
      period_days: periodDays,
      city: 'Pune',
    });
  };

  const handleDownload = async (report: Report) => {
    try {
      const res = await api.get(report.download_url, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ecosphere-${report.report_type}-${formatDate(report.generated_at)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded: ${report.title}`);
    } catch {
      toast.error('Download failed');
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-6 py-5">
        <div className="mb-6">
          <h1 className="font-display text-3xl font-medium text-[var(--color-text)]">Reports</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1">
            Generate PDF environmental reports from live data and AI analysis
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: generate form */}
          <div className="lg:col-span-1 space-y-4">
            <Card
              header={<CardHeader title="Generate New Report" icon={<Plus size={14} />} />}
            >
              <div className="p-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--color-text-muted)] mb-2 uppercase tracking-wide">
                    Report type
                  </label>
                  <div className="space-y-2">
                    {REPORT_TYPES.map((rt) => (
                      <button
                        key={rt.value}
                        onClick={() => setSelectedType(rt.value)}
                        className={`w-full text-left p-3 rounded-[var(--radius-md)] border transition-colors ${
                          selectedType === rt.value
                            ? 'border-[var(--color-primary)] bg-[rgba(45,74,62,0.08)] dark:bg-[rgba(78,144,128,0.12)]'
                            : 'border-[var(--color-border)] hover:bg-[var(--color-bg-subtle)]'
                        }`}
                      >
                        <p className={`text-sm font-medium ${selectedType === rt.value ? 'text-[var(--color-primary)]' : 'text-[var(--color-text)]'}`}>
                          {rt.label}
                        </p>
                        <p className="text-xs text-[var(--color-text-subtle)] mt-0.5 leading-tight">
                          {rt.description}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--color-text-muted)] mb-2 uppercase tracking-wide">
                    Time period
                  </label>
                  <select
                    value={periodDays}
                    onChange={(e) => setPeriodDays(Number(e.target.value))}
                    className="w-full bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-[var(--radius-md)] px-3 py-2 text-sm text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
                  >
                    <option value={7}>Last 7 days</option>
                    <option value={30}>Last 30 days</option>
                    <option value={90}>Last 90 days</option>
                    <option value={365}>Last year</option>
                  </select>
                </div>

                <div className="text-xs text-[var(--color-text-subtle)] bg-[var(--color-bg-subtle)] rounded-[var(--radius-md)] p-3">
                  <p className="font-medium text-[var(--color-text-muted)] mb-1">Includes</p>
                  <ul className="space-y-0.5">
                    <li>· Real monitoring data from Open-Meteo, OpenAQ, USGS</li>
                    <li>· AI-generated analysis (Groq Llama 3.3 70B)</li>
                    <li>· WHO / CPCB exceedance summary</li>
                    <li>· Source citations from RAG corpus</li>
                  </ul>
                </div>

                <button
                  id="generate-report-btn"
                  onClick={handleGenerate}
                  disabled={generateMutation.isPending}
                  className="w-full flex items-center justify-center gap-2 bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white font-medium text-sm rounded-[var(--radius-md)] px-4 py-2.5 transition-colors disabled:opacity-60"
                >
                  {generateMutation.isPending ? (
                    <><Loader2 size={14} className="animate-spin" />Generating…</>
                  ) : (
                    <><FileText size={14} />Generate PDF Report</>
                  )}
                </button>
              </div>
            </Card>
          </div>

          {/* Right: reports list */}
          <div className="lg:col-span-2">
            <Card
              header={
                <CardHeader
                  title="Generated Reports"
                  subtitle={`${(reports ?? []).length} reports`}
                  icon={<FileText size={14} />}
                />
              }
            >
              <div className="divide-y divide-[var(--color-border-subtle)]">
                {isLoading ? (
                  <div className="p-6 space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="skeleton h-16 w-full rounded" />
                    ))}
                  </div>
                ) : (reports ?? []).length === 0 ? (
                  <div className="py-16 text-center">
                    <FileText size={32} className="mx-auto text-[var(--color-text-subtle)] mb-3" />
                    <p className="text-sm font-medium text-[var(--color-text-muted)]">
                      No reports generated yet
                    </p>
                    <p className="text-xs text-[var(--color-text-subtle)] mt-1 max-w-xs mx-auto">
                      Generate your first environmental report using the form on the left.
                    </p>
                  </div>
                ) : (
                  (reports ?? []).map((report, i) => (
                    <motion.div
                      key={report.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="flex items-center gap-4 px-4 py-3.5 hover:bg-[var(--color-bg-subtle)] transition-colors"
                    >
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        report.status === 'ready' ? 'bg-[#EBF5F1] text-[var(--color-success)]' :
                        report.status === 'generating' ? 'bg-[#FFF8EB] text-[var(--color-warning)]' :
                        'bg-[#FFF1EE] text-[var(--color-danger)]'
                      }`}>
                        {report.status === 'generating'
                          ? <Loader2 size={14} className="animate-spin" />
                          : report.status === 'ready'
                            ? <CheckCircle size={14} />
                            : <FileText size={14} />
                        }
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-medium text-[var(--color-text)] truncate">
                            {report.title}
                          </p>
                          <Badge variant="outline" size="sm">{report.report_type.replace(/_/g, ' ')}</Badge>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-[var(--color-text-subtle)] flex items-center gap-1">
                            <Clock size={10} />
                            {relativeTime(report.generated_at)}
                          </span>
                          {report.file_size_kb > 0 && (
                            <>
                              <span className="text-[var(--color-border)]">·</span>
                              <span className="text-xs text-[var(--color-text-subtle)] font-mono">
                                {(report.file_size_kb / 1024).toFixed(1)} MB
                              </span>
                            </>
                          )}
                          <span className="text-[var(--color-border)]">·</span>
                          <span className="text-xs text-[var(--color-text-subtle)]">
                            {report.city} · {report.period_days}d
                          </span>
                        </div>
                      </div>

                      {report.status === 'ready' && (
                        <button
                          onClick={() => handleDownload(report)}
                          className="flex items-center gap-1.5 text-xs text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] font-medium transition-colors flex-shrink-0 px-3 py-1.5 rounded border border-[var(--color-primary)]/30 hover:bg-[rgba(45,74,62,0.05)]"
                        >
                          <Download size={12} />
                          Download PDF
                        </button>
                      )}
                      {report.status === 'generating' && (
                        <Badge variant="warning" size="sm" dot>Generating…</Badge>
                      )}
                    </motion.div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
