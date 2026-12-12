import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, X, Loader2 } from 'lucide-react';
import type { AqiTelemetryResponse, CityLocation, SensitivityProfile } from '../types/airaware';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AiAssistantDrawerProps {
  open: boolean;
  pendingPrompt: string | null;
  activeLocation: CityLocation;
  telemetry: AqiTelemetryResponse | null;
  sensitivityProfile: SensitivityProfile;
  onToggleOpen: (open: boolean) => void;
  onConsumePendingPrompt: () => void;
}

export function AiAssistantDrawer({
  open,
  pendingPrompt,
  activeLocation,
  telemetry,
  sensitivityProfile,
  onToggleOpen,
  onConsumePendingPrompt,
}: AiAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me about current pollutant levels, the 24-hour forecast, or outdoor precautions for your selected city.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          context: telemetry
            ? {
                locationName: `${activeLocation.name}, ${activeLocation.country}`,
                usAqi: telemetry.current.usAqi,
                category: telemetry.current.category,
                dominantPollutant: telemetry.current.dominantPollutant,
                pm25: telemetry.current.pollutants.pm25,
                pm10: telemetry.current.pollutants.pm10,
                co: telemetry.current.pollutants.co,
                no2: telemetry.current.pollutants.no2,
                o3: telemetry.current.pollutants.o3,
                trendDirection: telemetry.forecast.trendDirection,
                peakAqi: telemetry.forecast.peakAqi,
                sensitivityProfile,
              }
            : {
                locationName: activeLocation.name,
                sensitivityProfile,
              },
        }),
      });

      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'AI Assistant could not generate a response.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply!,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Assistant.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && pendingPrompt) {
      const prompt = pendingPrompt;
      onConsumePendingPrompt();
      void sendMessage(prompt);
    }
  }, [open, pendingPrompt]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => onToggleOpen(true)}
          aria-label="Open AirAware AI Assistant"
          className="fixed bottom-4 right-4 z-40 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-[#04100A] shadow-xl transition-transform hover:bg-emerald-400 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          <MessageSquare className="h-4 w-4" />
          <span>AI Assistant</span>
        </button>
      )}

      {open && (
        <aside
          aria-label="AirAware AI Assistant"
          className="fixed bottom-4 right-4 z-50 flex h-[480px] max-h-[82vh] w-[calc(100vw-2rem)] max-w-[390px] flex-col overflow-hidden rounded-xl border border-emerald-900/90 bg-[#0A130F] shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-emerald-950 bg-[#060A08] px-4 py-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">AirAware Assistant</h3>
              <p className="text-[11px] text-[#8AA597]">
                Grounded in {activeLocation.name} live telemetry
              </p>
            </div>
            <button
              type="button"
              aria-label="Close AI Assistant"
              onClick={() => onToggleOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#8AA597] hover:bg-emerald-950/60 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                  msg.role === 'user'
                    ? 'ml-auto bg-emerald-500 text-[#04100A] font-medium'
                    : 'border border-emerald-950 bg-[#0E1B15] text-[#DCEAE2]'
                }`}
              >
                {msg.text}
              </div>
            ))}

            {loading && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-950 bg-[#0E1B15] px-3 py-2 text-xs text-[#9AB3A6]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                <span>Analyzing telemetry...</span>
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </p>
            )}
          </div>

          <div className="border-t border-emerald-950 bg-[#060A08] p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {[
                `Is it safe to jog outside in ${activeLocation.name}?`,
                'Explain PM2.5 vs PM10 simply',
              ].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => void sendMessage(quick)}
                  className="rounded border border-emerald-950 bg-[#0B1410] px-2.5 py-1 text-[11px] text-[#A7BDB1] hover:border-emerald-700 hover:text-white cursor-pointer"
                >
                  {quick}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <label htmlFor="ai-chat-input" className="sr-only">
                Ask about air quality
              </label>
              <input
                id="ai-chat-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about AQI, masks, or forecast..."
                maxLength={1000}
                className="min-h-[40px] flex-1 rounded-lg border border-emerald-900/80 bg-[#0B1410] px-3 text-xs text-white placeholder-[#6D897A] focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-emerald-500 text-[#04100A] transition-colors hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </aside>
      )}
    </>
  );
}
