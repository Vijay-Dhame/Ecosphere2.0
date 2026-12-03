import React from 'react';
import { motion } from 'framer-motion';
import { Wind, Droplets, Thermometer, Zap, TreePine, AlertTriangle, FileText, Activity } from 'lucide-react';
import { Card, CardHeader, StatCard } from '@/components/ui/Card';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { Badge, aqiToCategory, aqiCategoryLabel } from '@/components/ui/Badge';
import { ChatBubble, ChatBubbleSkeleton, type ChatMessage } from '@/components/ui/ChatBubble';
import { TraceStep, AgentTracePanel, type TraceStepData } from '@/components/ui/TraceStep';

// ── Sample data ───────────────────────────────────────────────────────────────
interface AQIRow {
  station: string;
  city: string;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  aqi: number;
  timestamp: string;
}

const sampleAQIData: AQIRow[] = [
  { station: 'Shivajinagar', city: 'Pune', pm25: 38.2, pm10: 71.4, no2: 42.1, o3: 28.6, aqi: 108, timestamp: '2026-09-22T09:00:00Z' },
  { station: 'Alandi Road', city: 'Pune', pm25: 52.7, pm10: 94.3, no2: 55.8, o3: 31.2, aqi: 141, timestamp: '2026-09-22T09:00:00Z' },
  { station: 'Hadapsar', city: 'Pune', pm25: 21.4, pm10: 48.9, no2: 28.4, o3: 22.1, aqi: 71, timestamp: '2026-09-22T09:00:00Z' },
  { station: 'Pimpri', city: 'Pune', pm25: 67.3, pm10: 112.6, no2: 78.2, o3: 44.8, aqi: 163, timestamp: '2026-09-22T09:00:00Z' },
  { station: 'Katraj', city: 'Pune', pm25: 12.8, pm10: 31.2, no2: 18.9, o3: 19.4, aqi: 54, timestamp: '2026-09-22T09:00:00Z' },
  { station: 'Bhosari', city: 'Pune', pm25: 88.4, pm10: 141.2, no2: 91.7, o3: 58.3, aqi: 201, timestamp: '2026-09-22T09:00:00Z' },
];

const aqiColumns: ColumnDef<AQIRow>[] = [
  { key: 'station', header: 'Station', sortable: true, width: '140px' },
  { key: 'city', header: 'City', sortable: true, width: '80px' },
  {
    key: 'pm25',
    header: 'PM2.5',
    unit: 'µg/m³',
    sortable: true,
    align: 'right',
    render: (v) => {
      const val = v as number;
      return <span className={val > 35 ? 'text-[var(--color-danger)] font-medium' : ''}>{val.toFixed(1)}</span>;
    },
  },
  { key: 'pm10', header: 'PM10', unit: 'µg/m³', sortable: true, align: 'right', render: (v) => (v as number).toFixed(1) },
  { key: 'no2', header: 'NO₂', unit: 'µg/m³', sortable: true, align: 'right', render: (v) => (v as number).toFixed(1) },
  { key: 'o3', header: 'O₃', unit: 'µg/m³', sortable: true, align: 'right', render: (v) => (v as number).toFixed(1) },
  {
    key: 'aqi',
    header: 'AQI',
    sortable: true,
    align: 'right',
    render: (v) => {
      const aqi = v as number;
      const cat = aqiToCategory(aqi);
      return <Badge aqiCategory={cat} dot>{aqi} — {aqiCategoryLabel(cat)}</Badge>;
    },
  },
];

const chatMessages: ChatMessage[] = [
  {
    id: '1',
    role: 'user',
    content: 'What is the current PM2.5 level in Pune, and how does it compare to WHO guidelines?',
    timestamp: new Date(Date.now() - 120000).toISOString(),
  },
  {
    id: '2',
    role: 'assistant',
    content: `**PM2.5 in Pune is currently 38.2 µg/m³** at Shivajinagar (09:00 IST), which is **2.5× the WHO 24-hour guideline** of 15 µg/m³.

Over the last 30 days, PM2.5 exceeded WHO guidelines on **19 of 30 days**. The Bhosari and Pimpri industrial corridors consistently show the highest readings (67–88 µg/m³), driven by vehicular traffic and manufacturing activity.

**Recommended action**: Sensitive groups (children, elderly, people with respiratory conditions) should limit outdoor exposure today.`,
    timestamp: new Date(Date.now() - 100000).toISOString(),
    agents: ['PollutionAgent', 'KnowledgeRAGAgent'],
  },
];

const traceSteps: TraceStepData[] = [
  {
    id: 'sup',
    agentName: 'Supervisor',
    agentType: 'supervisor',
    status: 'done',
    output: 'Routing to PollutionAgent and KnowledgeRAGAgent',
    toolCalls: [{ name: 'route_query', input: '{ query: "PM2.5 Pune WHO" }', output: '["pollution", "knowledge"]', durationMs: 148 }],
    startedAt: new Date(Date.now() - 110000).toISOString(),
    finishedAt: new Date(Date.now() - 109800).toISOString(),
  },
  {
    id: 'pol',
    agentName: 'PollutionAgent',
    agentType: 'pollution',
    status: 'done',
    toolCalls: [
      {
        name: 'fetch_openmeteo_aqi',
        input: '{ lat: 18.5204, lon: 73.8567, variables: ["pm2_5","pm10","no2","ozone"] }',
        output: '{ pm2_5: 38.2, pm10: 71.4, no2: 42.1, ozone: 28.6 }',
        source: 'air-quality-api.open-meteo.com',
        durationMs: 312,
      },
      {
        name: 'fetch_openaq_stations',
        input: '{ city: "Pune", limit: 10 }',
        output: '6 stations returned',
        source: 'api.openaq.org/v3',
        durationMs: 487,
      },
    ],
    output: 'PM2.5: 38.2 µg/m³ · AQI: 108 (Moderate/Unhealthy boundary)',
    startedAt: new Date(Date.now() - 109000).toISOString(),
    finishedAt: new Date(Date.now() - 108000).toISOString(),
  },
  {
    id: 'rag',
    agentName: 'KnowledgeRAGAgent',
    agentType: 'knowledge',
    status: 'done',
    toolCalls: [
      {
        name: 'retrieve_chunks',
        input: '{ query: "WHO PM2.5 24-hour guideline", k: 3 }',
        output: '3 chunks from WHO_AQ_Guidelines_2021.pdf',
        source: 'ChromaDB / ecosphere_docs',
        durationMs: 89,
      },
    ],
    output: 'WHO 24-hour PM2.5 guideline: 15 µg/m³ (WHO AQ Guidelines 2021, p.12)',
    startedAt: new Date(Date.now() - 109000).toISOString(),
    finishedAt: new Date(Date.now() - 108500).toISOString(),
  },
];

// ── Style Guide page ──────────────────────────────────────────────────────────
export function StyleGuide() {
  return (
    <div className="min-h-screen bg-[var(--color-bg)] p-8">
      <div className="max-w-5xl mx-auto space-y-16">

        {/* Header */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--color-text-subtle)] mb-2">
            EcoSphere AI — Design System
          </p>
          <h1 className="font-display text-4xl font-medium text-[var(--color-text)]">
            Component Style Guide
          </h1>
          <p className="text-[var(--color-text-muted)] mt-2 max-w-2xl">
            Five core components built to the EcoSphere design rules — earth-toned palette, Fraunces headings,
            IBM Plex Sans body, real environmental data units.
          </p>
        </motion.div>

        {/* Typography specimen */}
        <Section title="Typography">
          <div className="space-y-4">
            <div>
              <p className="text-2xs uppercase tracking-widest text-[var(--color-text-subtle)] mb-2">Display (Fraunces) — headings only</p>
              <h1 className="font-display text-5xl font-medium">PM2.5 in Pune exceeded WHO guidelines on 14 of the last 30 days.</h1>
              <h2 className="font-display text-3xl font-medium mt-2">Air Quality Index — Shivajinagar Station</h2>
              <h3 className="font-display text-2xl font-medium mt-2">Water discharge at USGS Site 03218500: 342 m³/s</h3>
            </div>
            <div>
              <p className="text-2xs uppercase tracking-widest text-[var(--color-text-subtle)] mb-2">Body (IBM Plex Sans)</p>
              <p className="text-base text-[var(--color-text)]">
                Particulate matter with aerodynamic diameter ≤ 2.5 µm (PM2.5) penetrates deep into lung tissue and the cardiovascular system.
                The WHO 24-hour guideline of 15 µg/m³ was exceeded at 4 of 6 Pune monitoring stations during the current monitoring period.
              </p>
              <p className="text-sm text-[var(--color-text-muted)] mt-2">
                Source: OpenAQ v3 · Open-Meteo Air Quality API · WHO Air Quality Guidelines, 2021
              </p>
              <code className="font-mono text-sm text-[var(--color-text-subtle)] mt-2 block">
                GET /api/monitoring/aqi?lat=18.5204&lon=73.8567&pollutants=pm2_5,no2,o3
              </code>
            </div>
          </div>
        </Section>

        {/* Color palette */}
        <Section title="Color Palette">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <ColorSwatch label="Canvas (bg)" hex="#F7F5F0" class_="bg-[#F7F5F0] border" />
            <ColorSwatch label="Forest (primary)" hex="#2D4A3E" class_="bg-[#2D4A3E]" light />
            <ColorSwatch label="Charcoal (text)" hex="#1C2826" class_="bg-[#1C2826]" light />
            <ColorSwatch label="Amber (accent)" hex="#D97706" class_="bg-[#D97706]" light />
            <ColorSwatch label="Success green" hex="#2D6A5C" class_="bg-[#2D6A5C]" light />
            <ColorSwatch label="Danger rust" hex="#C73010" class_="bg-[#C73010]" light />
            <ColorSwatch label="Dark bg" hex="#141F1C" class_="bg-[#141F1C]" light />
            <ColorSwatch label="Muted text" hex="#4A5E5A" class_="bg-[#4A5E5A]" light />
          </div>
        </Section>

        {/* Component 1: Card */}
        <Section title="1. Card" subtitle="Used for data panels, chart containers, and info blocks.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Card animate header={<CardHeader title="PM2.5 Concentration" unit="µg/m³" subtitle="Shivajinagar station · Live" icon={<Wind size={14} />} />}>
              <p className="text-3xl font-display font-semibold text-[var(--color-danger)]">38.2</p>
              <p className="text-sm text-[var(--color-text-muted)] mt-1">
                2.5× the WHO 24-hour guideline (15 µg/m³)
              </p>
            </Card>
            <Card animate loading header={<CardHeader title="Loading state" subtitle="Skeleton matches content shape" icon={<Droplets size={14} />} />} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
            <StatCard label="Temperature" value="28.4" unit="°C" icon={<Thermometer size={14} />} delta={2.1} deltaLabel="vs. yesterday" />
            <StatCard label="CO₂ Intensity" value="412" unit="gCO₂/kWh" icon={<Zap size={14} />} severity="warning" delta={8.3} deltaLabel="vs. last week" />
            <StatCard label="Discharge" value="342" unit="m³/s" icon={<Droplets size={14} />} severity="good" />
            <StatCard label="Forest Cover" value="61.4" unit="%" icon={<TreePine size={14} />} severity="good" delta={-0.8} deltaLabel="vs. 2020" />
          </div>
        </Section>

        {/* Component 2: DataTable */}
        <Section title="2. DataTable" subtitle="Sticky headers, sortable columns, row count. Real pollutant names and units.">
          <DataTable
            columns={aqiColumns as unknown as ColumnDef<Record<string, unknown>>[]}
            data={sampleAQIData as unknown as Record<string, unknown>[]}
            showRowCount
            caption="Air quality readings from CPCB-aligned monitoring stations in Pune Metropolitan Area — 22 Sep 2026, 09:00 IST"
            maxHeight="320px"
          />
        </Section>

        {/* Component 3: Badge */}
        <Section title="3. Badge" subtitle="AQI categories (EPA/WHO scale), alert severity, data source labels.">
          <div className="space-y-4">
            <div>
              <p className="text-2xs uppercase tracking-widest text-[var(--color-text-subtle)] mb-2">AQI Categories</p>
              <div className="flex flex-wrap gap-2">
                <Badge aqiCategory="good" dot>Good (AQI ≤ 50)</Badge>
                <Badge aqiCategory="moderate" dot>Moderate (51–100)</Badge>
                <Badge aqiCategory="unhealthy-sensitive" dot>Unhealthy (Sensitive) (101–150)</Badge>
                <Badge aqiCategory="unhealthy" dot>Unhealthy (151–200)</Badge>
                <Badge aqiCategory="very-unhealthy" dot>Very Unhealthy (201–300)</Badge>
                <Badge aqiCategory="hazardous" dot>Hazardous (301+)</Badge>
              </div>
            </div>
            <div>
              <p className="text-2xs uppercase tracking-widest text-[var(--color-text-subtle)] mb-2">Alert Severity</p>
              <div className="flex flex-wrap gap-2">
                <Badge variant="good">WHO Compliant</Badge>
                <Badge variant="warning" dot><AlertTriangle size={10} /> Exceedance — 14 days</Badge>
                <Badge variant="danger" dot>Alert — PM2.5 &gt; 55 µg/m³</Badge>
                <Badge variant="critical">Critical — AQI Hazardous</Badge>
              </div>
            </div>
            <div>
              <p className="text-2xs uppercase tracking-widest text-[var(--color-text-subtle)] mb-2">Data Sources</p>
              <div className="flex flex-wrap gap-2">
                <Badge variant="info" size="sm">Open-Meteo</Badge>
                <Badge variant="info" size="sm">OpenAQ v3</Badge>
                <Badge variant="info" size="sm">USGS Water Services</Badge>
                <Badge variant="info" size="sm">Climate TRACE</Badge>
                <Badge variant="outline" size="sm"><FileText size={10} className="mr-1" /> WHO AQ Guidelines 2021</Badge>
                <Badge variant="outline" size="sm"><FileText size={10} className="mr-1" /> IPCC AR6 SPM</Badge>
              </div>
            </div>
          </div>
        </Section>

        {/* Component 4: ChatBubble */}
        <Section title="4. ChatBubble" subtitle="User and assistant messages with agent attribution, inline markdown, copy button.">
          <div className="max-w-2xl space-y-4">
            {chatMessages.map((msg) => (
              <ChatBubble key={msg.id} message={msg} showCursor={false} />
            ))}
            <ChatBubbleSkeleton />
          </div>
        </Section>

        {/* Component 5: TraceStep / AgentTracePanel */}
        <Section title="5. TraceStep" subtitle="Live agent execution trace — expandable tool calls with inputs, outputs, API sources.">
          <AgentTracePanel steps={traceSteps} />
        </Section>

        {/* Empty state demo */}
        <Section title="Empty States" subtitle="Specific to the feature — never generic.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Card>
              <DataTable
                columns={aqiColumns.slice(0, 3)}
                data={[]}
                emptyMessage="No pollution alerts for Pune in the last 7 days"
                emptyDescription="All monitored pollutants were within WHO-recommended thresholds."
                showRowCount
                maxHeight="200px"
              />
            </Card>
            <Card>
              <div className="flex flex-col items-center justify-center py-10 gap-3">
                <Activity size={32} className="text-[var(--color-text-subtle)]" />
                <p className="text-sm font-medium text-[var(--color-text-muted)]">
                  No USGS gauge data for selected period
                </p>
                <p className="text-xs text-[var(--color-text-subtle)] text-center max-w-xs">
                  Water discharge data for the Mula-Mutha river basin is unavailable for dates before 2020.
                  Try selecting a date after Jan 2020.
                </p>
              </div>
            </Card>
          </div>
        </Section>

      </div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="space-y-4"
    >
      <div className="border-b border-[var(--color-border)] pb-3">
        <h2 className="font-display text-2xl font-medium">{title}</h2>
        {subtitle && (
          <p className="text-sm text-[var(--color-text-muted)] mt-1">{subtitle}</p>
        )}
      </div>
      {children}
    </motion.section>
  );
}

function ColorSwatch({
  label,
  hex,
  class_,
  light = false,
}: {
  label: string;
  hex: string;
  class_: string;
  light?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className={`h-16 rounded-[var(--radius-lg)] ${class_}`} />
      <div>
        <p className="text-sm font-medium text-[var(--color-text)]">{label}</p>
        <p className="text-xs font-mono text-[var(--color-text-subtle)]">{hex}</p>
      </div>
    </div>
  );
}
