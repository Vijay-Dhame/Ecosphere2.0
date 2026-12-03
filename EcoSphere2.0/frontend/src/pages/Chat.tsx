import { useState, useRef, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { toast } from 'sonner';
import { ChatBubble, ChatBubbleSkeleton, type ChatMessage } from '@/components/ui/ChatBubble';
import { AgentTracePanel, type TraceStepData } from '@/components/ui/TraceStep';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { API_BASE } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

// ── Types ─────────────────────────────────────────────────────────────────────
interface Citation {
  document: string;
  page: number;
  excerpt: string;
}

interface ExplainabilityObject {
  contributing_agents: string[];
  feature_importances: Record<string, number>;
  source_citations: Citation[];
  confidence_score: number;
  risk_level: 'low' | 'medium' | 'high' | 'critical';
}

interface StreamEvent {
  type: 'agent_start' | 'agent_tool_call' | 'agent_done' | 'token' | 'xai' | 'error';
  data: Record<string, unknown>;
}

const EXAMPLE_QUERIES = [
  'What is the current PM2.5 level in Pune, and how does it compare to WHO guidelines?',
  'Explain the trend in carbon emissions for the electricity sector in India over the last 5 years.',
  'What are the main health effects of long-term NO₂ exposure above 40 µg/m³?',
  'Summarize the current water discharge conditions and any flood risk indicators.',
];

const RISK_COLORS = {
  low: 'good' as const,
  medium: 'warning' as const,
  high: 'danger' as const,
  critical: 'critical' as const,
};

export function Chat() {
  const [searchParams] = useSearchParams();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [traceSteps, setTraceSteps] = useState<TraceStepData[]>([]);
  const [xai, setXai] = useState<ExplainabilityObject | null>(null);
  const [input, setInput] = useState(searchParams.get('q') ?? '');
  const [streaming, setStreaming] = useState(false);
  const [showTrace, setShowTrace] = useState(true);
  const [showXai, setShowXai] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Auto-submit if query param provided
  useEffect(() => {
    const q = searchParams.get('q');
    if (q && messages.length === 0) {
      setInput(q);
      const timer = window.setTimeout(() => handleSend(q), 300);
      return () => window.clearTimeout(timer);
    }
  }, []);

  const handleSend = useCallback(async (queryOverride?: string) => {
    const query = queryOverride ?? input.trim();
    if (!query || streaming) return;

    setInput('');
    setStreaming(true);
    setTraceSteps([]);
    setXai(null);
    setShowXai(false);

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: query,
      timestamp: new Date().toISOString(),
    };

    const assistantId = crypto.randomUUID();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      streaming: true,
      timestamp: new Date().toISOString(),
      agents: [],
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    try {
      abortRef.current = new AbortController();
      const token = useAuthStore.getState().token;

      const res = await fetch(`${API_BASE}/api/agents/query`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ query, lat: 18.5204, lon: 73.8567, city: 'Pune' }),
        signal: abortRef.current.signal,
      });

      if (res.status === 401) {
        useAuthStore.getState().logout();
        return;
      }
      if (res.status === 429) throw new Error('Too many questions. Try again in a minute.');
      if (!res.ok || !res.body) throw new Error('The chat server could not accept this question.');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      let completed = false;
      let hasAnswer = false;
      try {
        while (!completed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const raw = line.slice(6).trim();
            if (raw === '[DONE]') {
              completed = true;
              break;
            }
            const event: StreamEvent = JSON.parse(raw);
            if (event.type === 'error') {
              throw new Error(String(event.data.message ?? 'The analysis failed.'));
            }
            if (event.type === 'token' && String(event.data.text).trim()) hasAnswer = true;
            processEvent(event, assistantId);
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      if (!completed || !hasAnswer) throw new Error('The response ended before an answer was available.');

      setMessages((prev) =>
        prev.map((m) => m.id === assistantId ? { ...m, streaming: false } : m)
      );
      toast.success('EcoSphere analysis complete');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      console.error(err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, streaming: false, error: true, errorMessage: err instanceof Error ? err.message : 'The chat connection failed.' }
            : m
        )
      );
      toast.error('Agent query failed');
    } finally {
      setStreaming(false);
    }
  }, [input, streaming]);

  function processEvent(event: StreamEvent, assistantId: string) {
    switch (event.type) {
      case 'agent_start':
        setTraceSteps((prev) => {
          const id = event.data.agent_id as string;
          if (prev.find((s) => s.id === id)) return prev;
          return [...prev, {
            id,
            agentName: event.data.agent_name as string,
            agentType: event.data.agent_type as TraceStepData['agentType'],
            status: 'running',
            startedAt: new Date().toISOString(),
          }];
        });
        break;

      case 'agent_tool_call':
        setTraceSteps((prev) => prev.map((s) => s.id === event.data.agent_id ? {
          ...s,
          toolCalls: [...(s.toolCalls ?? []), {
            name: event.data.tool_name as string,
            input: event.data.input as string,
            output: event.data.output as string | undefined,
            source: event.data.source as string | undefined,
            durationMs: event.data.duration_ms as number | undefined,
          }],
        } : s));
        break;

      case 'agent_done':
        setTraceSteps((prev) => prev.map((s) => s.id === event.data.agent_id ? {
          ...s,
          status: event.data.error ? 'error' : 'done',
          output: event.data.output as string | undefined,
          finishedAt: new Date().toISOString(),
          errorMessage: event.data.error as string | undefined,
        } : s));
        // Track contributing agents
        setMessages((prev) => prev.map((m) => m.id === assistantId ? {
          ...m,
          agents: [...(m.agents ?? []), event.data.agent_name as string],
        } : m));
        break;

      case 'token':
        setMessages((prev) => prev.map((m) =>
          m.id === assistantId ? { ...m, content: m.content + (event.data.text as string) } : m
        ));
        break;

      case 'xai':
        setXai(event.data as unknown as ExplainabilityObject);
        break;
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="h-full flex overflow-hidden">
      {/* Main chat area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--color-border)] flex items-center justify-between flex-shrink-0">
          <div>
            <h1 className="font-display text-2xl font-medium text-[var(--color-text)]">
              AI Environmental Chat
            </h1>
            <p className="text-sm text-[var(--color-text-muted)]">
              6 specialist agents · Live monitoring defaults to Pune
            </p>
          </div>
          <button
            onClick={() => setShowTrace((v) => !v)}
            className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-bg-surface)]"
          >
            {showTrace ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            Agent trace
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {messages.length === 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6 py-4"
            >
              <div>
                <h2 className="font-display text-xl font-medium text-[var(--color-text)]">
                  What do you need to know?
                </h2>
                <p className="text-sm text-[var(--color-text-muted)] mt-1">
                  Ask about air quality, climate, water conditions, or carbon emissions.
                  Source details appear when the agents find relevant data.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {EXAMPLE_QUERIES.map((q) => (
                  <button
                    key={q}
                    onClick={() => { setInput(q); handleSend(q); }}
                    className="text-left text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text)] bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-lg p-3 hover:bg-[var(--color-bg-subtle)] transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <ChatBubble
                key={msg.id}
                message={msg}
                showCursor={msg.streaming && msg.role === 'assistant'}
              />
            ))}
          </AnimatePresence>

          {streaming && messages[messages.length - 1]?.role === 'user' && (
            <ChatBubbleSkeleton />
          )}

          {/* XAI panel */}
          {xai && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="ml-10"
            >
              <button
                onClick={() => setShowXai((v) => !v)}
                className="flex items-center gap-2 text-xs text-[var(--color-text-subtle)] hover:text-[var(--color-text)] transition-colors mb-2"
              >
                <Info size={12} />
                {showXai ? 'Hide' : 'Show'} explanation — why this answer
                <ChevronDown size={12} className={showXai ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>

              <AnimatePresence>
                {showXai && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                  >
                    <XAIPanel xai={xai} />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="px-6 py-4 border-t border-[var(--color-border)] flex-shrink-0">
          <div className="flex items-end gap-3 bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-xl p-3 focus-within:border-[var(--color-accent)] transition-colors">
            <textarea
              ref={inputRef}
              id="chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about PM2.5, water discharge, carbon intensity, IPCC findings…"
              maxLength={4000}
              rows={1}
              disabled={streaming}
              className="flex-1 bg-transparent text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-subtle)] resize-none outline-none leading-relaxed"
              style={{ maxHeight: '120px', overflowY: 'auto' }}
            />
            <button
              id="chat-send"
              onClick={() => handleSend()}
              disabled={!input.trim() || streaming}
              className="w-8 h-8 rounded-lg bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white flex items-center justify-center flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Send size={14} />
            </button>
          </div>
          <p className="text-2xs text-[var(--color-text-subtle)] mt-1.5 text-center">
            Shift+Enter for newline · Enter to send · Answers cite real data sources
          </p>
        </div>
      </div>

      {/* Agent trace sidebar */}
      <AnimatePresence>
        {showTrace && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 320, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="border-l border-[var(--color-border)] flex-shrink-0 overflow-hidden"
          >
            <div className="w-80 h-full overflow-y-auto p-4">
              <AgentTracePanel steps={traceSteps} loading={streaming} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── XAI Panel ─────────────────────────────────────────────────────────────────
function XAIPanel({ xai }: { xai: ExplainabilityObject }) {
  const maxImp = Math.max(...Object.values(xai.feature_importances));

  return (
    <Card variant="outlined" padding="none" className="overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)] flex items-center justify-between">
        <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
          Why this answer
        </p>
        <div className="flex items-center gap-2">
          <Badge variant={RISK_COLORS[xai.risk_level]} size="sm">
            {xai.risk_level} risk
          </Badge>
          <span className="text-xs font-mono text-[var(--color-text-subtle)]">
            {(xai.confidence_score * 100).toFixed(0)}% confidence
          </span>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Contributing agents */}
        <div>
          <p className="text-2xs font-semibold uppercase tracking-wide text-[var(--color-text-subtle)] mb-2">
            Contributing agents
          </p>
          <div className="flex flex-wrap gap-1.5">
            {xai.contributing_agents.map((a) => (
              <Badge key={a} variant="info" size="sm">{a}</Badge>
            ))}
          </div>
        </div>

        {/* Feature importances */}
        {Object.keys(xai.feature_importances).length > 0 && (
          <div>
            <p className="text-2xs font-semibold uppercase tracking-wide text-[var(--color-text-subtle)] mb-2">
              Feature importances (ML model)
            </p>
            <div className="space-y-1.5">
              {Object.entries(xai.feature_importances)
                .sort(([, a], [, b]) => b - a)
                .slice(0, 6)
                .map(([feat, imp]) => (
                  <div key={feat} className="flex items-center gap-2">
                    <p className="text-xs text-[var(--color-text-muted)] w-28 truncate font-mono">{feat}</p>
                    <div className="flex-1 h-1.5 bg-[var(--color-bg-subtle)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[var(--color-accent)] rounded-full"
                        style={{ width: `${(imp / maxImp) * 100}%` }}
                      />
                    </div>
                    <span className="text-2xs font-mono text-[var(--color-text-subtle)] w-8 text-right">
                      {imp.toFixed(3)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Citations */}
        {xai.source_citations.length > 0 && (
          <div>
            <p className="text-2xs font-semibold uppercase tracking-wide text-[var(--color-text-subtle)] mb-2">
              Sources cited
            </p>
            <div className="space-y-2">
              {xai.source_citations.map((c, i) => (
                <div
                  key={i}
                  className="text-xs border border-[var(--color-border-subtle)] rounded-[var(--radius-sm)] p-2.5"
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <Badge variant="outline" size="sm">{c.document}</Badge>
                    <span className="text-2xs text-[var(--color-text-subtle)] font-mono">p.{c.page}</span>
                  </div>
                  <p className="text-[var(--color-text-muted)] italic leading-relaxed">
                    "{c.excerpt}"
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
