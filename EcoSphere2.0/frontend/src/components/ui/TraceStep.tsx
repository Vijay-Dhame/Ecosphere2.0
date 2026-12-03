import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Circle,
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Database,
  Globe,
  Brain,
  Cpu,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from './Badge';

export type TraceStepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';

export interface TraceToolCall {
  name: string;
  /** Stringified input args summary */
  input: string;
  /** Stringified output summary */
  output?: string;
  /** API endpoint or data source called */
  source?: string;
  /** Duration in ms */
  durationMs?: number;
}

export interface TraceStepData {
  id: string;
  agentName: string;
  agentType: 'climate' | 'pollution' | 'water' | 'carbon' | 'waste' | 'knowledge' | 'supervisor' | 'synthesizer';
  status: TraceStepStatus;
  /** Tool calls made by this agent */
  toolCalls?: TraceToolCall[];
  /** Agent's final output summary */
  output?: string;
  /** Start timestamp */
  startedAt?: string;
  /** Finish timestamp */
  finishedAt?: string;
  /** Error message if status is 'error' */
  errorMessage?: string;
}

interface TraceStepProps {
  step: TraceStepData;
  isLast?: boolean;
}

const agentIcons: Record<TraceStepData['agentType'], React.ReactNode> = {
  supervisor: <Brain size={14} />,
  climate: <Globe size={14} />,
  pollution: <Globe size={14} />,
  water: <Database size={14} />,
  carbon: <Cpu size={14} />,
  waste: <Database size={14} />,
  knowledge: <Database size={14} />,
  synthesizer: <Brain size={14} />,
};

const agentColors: Record<TraceStepData['agentType'], string> = {
  supervisor: 'text-[var(--color-accent)] bg-[rgba(217,119,6,0.1)]',
  climate: 'text-[#2E6B9E] bg-[#EBF1F5]',
  pollution: 'text-[#C73010] bg-[#FFF1EE]',
  water: 'text-[#2D6A5C] bg-[#EBF5F1]',
  carbon: 'text-[#C05621] bg-[#FFF1E8]',
  waste: 'text-[#547872] bg-[#EEF1F0]',
  knowledge: 'text-[#6B4E8A] bg-[#F3EFFA]',
  synthesizer: 'text-[var(--color-accent)] bg-[rgba(217,119,6,0.1)]',
};

/** TraceStep — renders a single agent's execution step in the live trace panel. */
export function TraceStep({ step, isLast = false }: TraceStepProps) {
  const [expanded, setExpanded] = React.useState(step.status === 'running');

  // Auto-expand when running, keep open after done
  React.useEffect(() => {
    if (step.status === 'running') setExpanded(true);
  }, [step.status]);

  const duration =
    step.startedAt && step.finishedAt
      ? ((new Date(step.finishedAt).getTime() - new Date(step.startedAt).getTime()) / 1000).toFixed(1)
      : null;

  return (
    <div className={cn('trace-step', !isLast && 'pb-3')}>
      {/* Step header */}
      <div
        className="flex items-start gap-2 cursor-pointer group"
        onClick={() => setExpanded((v) => !v)}
        role="button"
        aria-expanded={expanded}
      >
        {/* Status icon */}
        <div className="flex-shrink-0 mt-0.5">
          <StepStatusIcon status={step.status} />
        </div>

        {/* Agent name + type */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div
              className={cn(
                'w-5 h-5 rounded flex items-center justify-center flex-shrink-0',
                agentColors[step.agentType],
              )}
            >
              {agentIcons[step.agentType]}
            </div>
            <span className="text-sm font-medium text-[var(--color-text)]">
              {step.agentName}
            </span>
            <Badge size="sm" variant="default">
              {step.agentType}
            </Badge>
            {step.status === 'running' && (
              <Badge size="sm" variant="info" dot>
                running
              </Badge>
            )}
            {step.status === 'done' && duration && (
              <span className="text-2xs text-[var(--color-text-subtle)] font-mono">
                {duration}s
              </span>
            )}
            {step.status === 'error' && (
              <Badge size="sm" variant="danger" dot>
                error
              </Badge>
            )}
          </div>
        </div>

        {/* Expand toggle */}
        <div className="flex-shrink-0 mt-0.5 text-[var(--color-text-subtle)] group-hover:text-[var(--color-text)] transition-colors">
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </div>
      </div>

      {/* Expanded content */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="mt-2 ml-7 space-y-2">
              {/* Tool calls */}
              {step.toolCalls && step.toolCalls.length > 0 && (
                <div className="space-y-1.5">
                  {step.toolCalls.map((tc, i) => (
                    <ToolCallItem key={i} toolCall={tc} />
                  ))}
                </div>
              )}

              {/* Agent output */}
              {step.output && (
                <div className="text-xs text-[var(--color-text-muted)] bg-[var(--color-bg-subtle)] rounded-[var(--radius-sm)] px-3 py-2 border border-[var(--color-border-subtle)]">
                  <p className="font-medium text-2xs text-[var(--color-text-subtle)] uppercase tracking-wide mb-1">
                    Agent Output
                  </p>
                  {step.output}
                </div>
              )}

              {/* Error */}
              {step.status === 'error' && step.errorMessage && (
                <div className="text-xs text-[var(--color-danger)] bg-[#FFF1EE] dark:bg-[#3D1209] rounded-[var(--radius-sm)] px-3 py-2 border border-[#FFBDB0] dark:border-[#5A1F10] flex items-start gap-1.5">
                  <AlertCircle size={12} className="flex-shrink-0 mt-0.5" />
                  {step.errorMessage}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StepStatusIcon({ status }: { status: TraceStepStatus }) {
  switch (status) {
    case 'done':
      return <CheckCircle2 size={16} className="text-[var(--color-success)]" />;
    case 'running':
      return <Loader2 size={16} className="text-[var(--color-accent)] animate-spin" />;
    case 'error':
      return <AlertCircle size={16} className="text-[var(--color-danger)]" />;
    case 'skipped':
      return <Circle size={16} className="text-[var(--color-border)]" />;
    default:
      return <Circle size={16} className="text-[var(--color-border)]" strokeDasharray="2 2" />;
  }
}

function ToolCallItem({ toolCall }: { toolCall: TraceToolCall }) {
  const [showOutput, setShowOutput] = React.useState(false);
  return (
    <div className="text-xs border border-[var(--color-border-subtle)] rounded-[var(--radius-sm)] overflow-hidden">
      <div
        className="flex items-center justify-between px-3 py-1.5 bg-[var(--color-bg-elevated)] cursor-pointer"
        onClick={() => setShowOutput((v) => !v)}
      >
        <div className="flex items-center gap-2">
          <span className="font-mono text-[var(--color-accent)] font-medium">{toolCall.name}</span>
          {toolCall.source && (
            <span className="text-2xs text-[var(--color-text-subtle)]">→ {toolCall.source}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {toolCall.durationMs && (
            <span className="text-2xs font-mono text-[var(--color-text-subtle)]">
              {toolCall.durationMs}ms
            </span>
          )}
          {toolCall.output && (
            <ChevronRight
              size={12}
              className={cn(
                'text-[var(--color-text-subtle)] transition-transform',
                showOutput && 'rotate-90',
              )}
            />
          )}
        </div>
      </div>

      {/* Input */}
      <div className="px-3 py-1.5 bg-[var(--color-bg-subtle)] border-t border-[var(--color-border-subtle)]">
        <span className="text-2xs text-[var(--color-text-subtle)] uppercase tracking-wide mr-2">
          Input
        </span>
        <code className="font-mono text-[var(--color-text-muted)]">{toolCall.input}</code>
      </div>

      {/* Output (expandable) */}
      <AnimatePresence initial={false}>
        {showOutput && toolCall.output && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            className="overflow-hidden"
          >
            <div className="px-3 py-1.5 bg-[var(--color-bg-surface)] border-t border-[var(--color-border-subtle)]">
              <span className="text-2xs text-[var(--color-text-subtle)] uppercase tracking-wide mr-2">
                Output
              </span>
              <code className="font-mono text-[var(--color-text-muted)] whitespace-pre-wrap break-all">
                {toolCall.output}
              </code>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Full agent trace panel — renders a list of TraceSteps */
interface AgentTracePanelProps {
  steps: TraceStepData[];
  loading?: boolean;
  className?: string;
}

export function AgentTracePanel({ steps, loading, className }: AgentTracePanelProps) {
  return (
    <div
      className={cn(
        'border border-[var(--color-border)] rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] overflow-hidden',
        className,
      )}
    >
      <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between">
        <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
          Agent Execution Trace
        </p>
        {loading && (
          <Badge size="sm" variant="info" dot>
            Running
          </Badge>
        )}
      </div>

      <div className="p-4">
        {steps.length === 0 && !loading ? (
          <p className="text-sm text-[var(--color-text-subtle)] text-center py-4">
            No trace yet — ask a question to see how EcoSphere agents collaborate.
          </p>
        ) : (
          <div className="space-y-0">
            {steps.map((step, i) => (
              <TraceStep key={step.id} step={step} isLast={i === steps.length - 1} />
            ))}
            {loading && (
              <div className="trace-step pb-3">
                <div className="flex items-center gap-2">
                  <Loader2 size={16} className="text-[var(--color-accent)] animate-spin flex-shrink-0" />
                  <span className="text-sm text-[var(--color-text-subtle)]">
                    Supervisor routing query…
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
