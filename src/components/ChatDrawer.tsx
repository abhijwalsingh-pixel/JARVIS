import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Globe, Send, Trash2, X } from 'lucide-react';
import { type StudioDirectiveInput } from '../simulation/physics';

export interface ChatSource {
  title: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: ChatSource[];
  directivesApplied?: number;
}

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  studioSnapshot: {
    subject: string;
    themeColor: string;
    params: Record<string, number>;
    paused: boolean;
    exploded: boolean;
  };
  onApplyDirectives: (directives: StudioDirectiveInput[]) => void;
}

const STARTER_PROMPTS = [
  'Switch hologram to Gold and load the Aero Supercar at 140 m/s.',
  'Simulate Moon gravity at 1.62 m/s² and 2600 K thermal output.',
  "I've been feeling burned out balancing work and personal goals lately.",
];

export function ChatDrawer({
  open,
  onClose,
  studioSnapshot,
  onApplyDirectives,
}: ChatDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      text: 'J.A.R.V.I.S. online. Ask me to switch 3D models, tune physics parameters, answer engineering questions, or talk through whatever is on your mind.',
    },
  ]);
  const [input, setInput] = useState('');
  const [enableSearch, setEnableSearch] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  if (!open) return null;

  async function sendMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setErrorMsg(null);
    setLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          studioState: studioSnapshot,
          enableSearch,
        }),
      });

      const data = (await response.json()) as {
        ok: boolean;
        reply?: string;
        directives?: StudioDirectiveInput[];
        sources?: ChatSource[];
        error?: string;
      };

      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Unable to reach J.A.R.V.I.S. assistant.');
      }

      const directives = Array.isArray(data.directives) ? data.directives : [];
      if (directives.length > 0) {
        onApplyDirectives(directives);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: data.reply || 'Updated.',
          sources: data.sources,
          directivesApplied: directives.length,
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <aside
      aria-label="J.A.R.V.I.S. AI Collaborator"
      className="w-full sm:w-[390px] shrink-0 border-l border-slate-800/90 bg-[#050c18] flex flex-col min-h-0 z-20"
    >
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-white tracking-wide">
            J.A.R.V.I.S. Collaborator
          </h2>
          <p className="text-[11px] text-slate-400">
            Voice of the studio — physics, code, and reflection
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  id: `reset-${Date.now()}`,
                  role: 'assistant',
                  text: 'Conversation cleared. Ready for the next simulation or conversation.',
                },
              ])
            }
            title="Clear conversation"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Assistant"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable multi-turn thread */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-lg px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-slate-800 text-slate-100 border border-slate-700'
                  : 'bg-[#081326] text-slate-200 border border-slate-800'
              }`}
            >
              {msg.text}
            </div>
            {msg.directivesApplied && msg.directivesApplied > 0 ? (
              <span className="mt-1 text-[11px] text-slate-400">
                Viewport synchronized ({msg.directivesApplied} update)
              </span>
            ) : null}
            {msg.sources && msg.sources.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[90%]">
                {msg.sources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#040a14] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white hover:border-slate-500"
                  >
                    <span className="truncate max-w-[160px]">{src.title}</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="text-xs text-slate-400 bg-[#081326] border border-slate-800 rounded-lg px-3 py-2 w-fit">
            Thinking...
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-md border border-rose-500/50 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Quick starter prompts */}
      {messages.length <= 2 && (
        <div className="px-4 pb-2 space-y-1.5">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void sendMessage(prompt)}
              className="w-full text-left rounded-md border border-slate-800 bg-[#081222] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white hover:border-slate-600 transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="p-3 border-t border-slate-800 space-y-2 bg-[#040a14]"
      >
        <div className="flex items-center justify-between text-xs text-slate-400">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={enableSearch}
              onChange={(e) => setEnableSearch(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900"
            />
            <Globe className="w-3.5 h-3.5" />
            <span>Enable Google Search verification</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Command 3D engine or talk with J.A.R.V.I.S..."
            aria-label="Message J.A.R.V.I.S."
            className="flex-1 rounded-md border border-slate-700 bg-[#081222] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-slate-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send message"
            className="inline-flex items-center justify-center rounded-md px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-45 cursor-pointer"
            style={{ backgroundColor: 'var(--holo-accent)' }}
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
