import React from 'react';
import { motion } from 'framer-motion';
import { Bot, User, Copy, Check, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from './Badge';

export type ChatRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  /** Streaming — true while tokens are still arriving */
  streaming?: boolean;
  /** ISO timestamp */
  timestamp: string;
  /** Which agents contributed (shown on assistant messages) */
  agents?: string[];
  /** Whether an error occurred during generation */
  error?: boolean;
  errorMessage?: string;
}

interface ChatBubbleProps {
  message: ChatMessage;
  /** Whether to show the streaming cursor */
  showCursor?: boolean;
}

/** Chat bubble — renders user and assistant messages with real environmental science copy. */
export function ChatBubble({ message, showCursor }: ChatBubbleProps) {
  const isUser = message.role === 'user';
  const isAssistant = message.role === 'assistant';
  const [copied, setCopied] = React.useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className={cn('flex gap-3 group', isUser && 'flex-row-reverse')}
    >
      {/* Avatar */}
      <div
        className={cn(
          'w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center mt-0.5',
          isUser
            ? 'bg-[var(--color-primary)] text-white'
            : 'bg-[var(--color-bg-subtle)] border border-[var(--color-border)] text-[var(--color-primary)]',
        )}
      >
        {isUser ? <User size={14} /> : <Bot size={14} />}
      </div>

      {/* Bubble */}
      <div className={cn('flex flex-col gap-1.5 max-w-[80%]', isUser && 'items-end')}>
        {/* Agents badge row — only on assistant messages */}
        {isAssistant && message.agents && message.agents.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {message.agents.map((agent) => (
              <Badge key={agent} size="sm" variant="info">
                {agent}
              </Badge>
            ))}
          </div>
        )}

        {/* Content */}
        <div
          className={cn(
            'rounded-[var(--radius-lg)] px-4 py-3 text-sm leading-relaxed relative',
            isUser
              ? 'bg-[var(--color-primary)] text-white rounded-tr-sm'
              : message.error
                ? 'bg-[#FFF1EE] border border-[#FFBDB0] text-[var(--color-danger)] dark:bg-[#3D1209] dark:border-[#5A1F10] dark:text-[#FF8A75] rounded-tl-sm'
                : 'bg-[var(--color-bg-surface)] border border-[var(--color-border)] text-[var(--color-text)] rounded-tl-sm shadow-[var(--shadow-card)]',
          )}
        >
          {message.error ? (
            <div className="flex items-start gap-2">
              <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
              <span>{message.errorMessage || 'Agent returned an error. Please try again.'}</span>
            </div>
          ) : (
            <>
              <MessageContent content={message.content} role={message.role} />
              {showCursor && message.streaming && (
                <span className="inline-block w-0.5 h-4 bg-current ml-0.5 animate-pulse align-middle" />
              )}
            </>
          )}
        </div>

        {/* Footer: timestamp + copy button */}
        <div
          className={cn(
            'flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity',
            isUser && 'flex-row-reverse',
          )}
        >
          <span className="text-2xs text-[var(--color-text-subtle)]">
            {formatTime(message.timestamp)}
          </span>
          {isAssistant && !message.error && (
            <button
              onClick={handleCopy}
              className="text-[var(--color-text-subtle)] hover:text-[var(--color-text)] transition-colors"
              title="Copy response"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

/** Renders markdown-ish content — handles bold, code spans, newlines */
function MessageContent({ content, role }: { content: string; role: ChatRole }) {
  // Basic markdown rendering: **bold**, `code`, line breaks
  const lines = content.split('\n');
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (!line) return <br key={i} />;
        // Render inline: **bold** and `code`
        const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <p key={i} className="leading-relaxed">
            {parts.map((part, j) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={j}>{part.slice(2, -2)}</strong>;
              }
              if (part.startsWith('`') && part.endsWith('`')) {
                return (
                  <code
                    key={j}
                    className={cn(
                      'font-mono text-xs px-1 py-0.5 rounded',
                      role === 'user'
                        ? 'bg-white/20'
                        : 'bg-[var(--color-bg-subtle)] text-[var(--color-text)]',
                    )}
                  >
                    {part.slice(1, -1)}
                  </code>
                );
              }
              return part;
            })}
          </p>
        );
      })}
    </div>
  );
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

/** Loading bubble — shown while the agent is starting */
export function ChatBubbleSkeleton() {
  return (
    <div className="flex gap-3">
      <div className="w-7 h-7 rounded-full flex-shrink-0 bg-[var(--color-bg-subtle)] border border-[var(--color-border)] flex items-center justify-center">
        <Bot size={14} className="text-[var(--color-primary)]" />
      </div>
      <div className="flex flex-col gap-2 mt-1">
        <div className="flex gap-1 items-center h-6">
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="w-1.5 h-1.5 rounded-full bg-[var(--color-primary)]"
              animate={{ y: [0, -4, 0] }}
              transition={{
                duration: 0.8,
                repeat: Infinity,
                delay: i * 0.15,
                ease: 'easeInOut',
              }}
            />
          ))}
        </div>
        <p className="text-xs text-[var(--color-text-subtle)]">
          EcoSphere agents are processing your query…
        </p>
      </div>
    </div>
  );
}
