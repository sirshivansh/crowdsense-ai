import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { useCrowdStore } from '../../store/useCrowdStore';
import { useScrollStore } from '../../store/useScrollStore';

/**
 * Operations Assistant drawer:
 * - During Scenes 01–06: trigger button lives inside the unified h-12 bottom bar (no floating overlap).
 * - During Scene 07 Dashboard: compact pill docks cleanly at bottom-4 right-4 with generous dashboard pb-24 clearance.
 */
export function ChatbotDrawer() {
  const activeScene = useScrollStore((s) => s.activeScene);
  const chatOpen = useScrollStore((s) => s.chatOpen);
  const setChatOpen = useScrollStore((s) => s.setChatOpen);
  const chatMessages = useCrowdStore((s) => s.chatMessages);
  const sendChatMessage = useCrowdStore((s) => s.sendChatMessage);
  const executeCopilotAction = useCrowdStore((s) => s.executeCopilotAction);
  const mode = useCrowdStore((s) => s.mode);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatOpen]);

  const submit = () => {
    const clean = draft.trim();
    if (!clean) return;
    sendChatMessage(clean);
    setDraft('');
  };

  if (!chatOpen) {
    // Scenes 01–06 already include the docked Ask Ops Bot trigger inside LayerControlDrawer bottom bar
    if (activeScene !== 6) return null;
    return (
      <button
        type="button"
        onClick={() => setChatOpen(true)}
        aria-label="Open stadium assistant"
        className="fixed bottom-5 right-5 z-40 h-9 px-4 rounded-[4px] font-mono uppercase tracking-wider font-semibold text-[11px] text-white flex items-center gap-2 shadow-2xl cursor-pointer transition-opacity hover:opacity-90 border border-white/15"
        style={{ backgroundColor: mode === 'emergency' ? '#c9333c' : 'var(--accent-primary)' }}
      >
        <MessageSquare size={13} />
        <span>Ask Ops Bot</span>
      </button>
    );
  }

  return (
    <div
      className={`fixed right-4 z-50 w-[348px] max-w-[92vw] h-[448px] cs-panel rounded-[4px] flex flex-col shadow-2xl overflow-hidden ${
        activeScene === 6 ? 'bottom-4' : 'bottom-14'
      }`}
      role="dialog"
      aria-label="CrowdSense Operations Assistant"
    >
      <div
        className="px-3.5 py-2.5 flex items-center justify-between border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <h3 className="font-display text-sm font-bold leading-tight">CrowdSense Copilot</h3>
          <p className="text-[10px] font-mono uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            {mode === 'emergency' ? 'Emergency guidance active' : 'Live citations & one-click actions'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setChatOpen(false)}
          aria-label="Close assistant"
          className="h-7 w-7 rounded-[3px] flex items-center justify-center cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {chatMessages.map((msg) => (
          <div key={msg.id} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[92%] rounded-[4px] px-3 py-2 text-xs leading-relaxed ${
                msg.sender === 'user' ? 'text-white' : ''
              }`}
              style={
                msg.sender === 'user'
                  ? { backgroundColor: 'var(--accent-primary)' }
                  : {
                      backgroundColor: 'var(--bg-surface-alt)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }
              }
            >
              {msg.text}
            </div>

            {/* Grounded Live Metric Citations */}
            {msg.sender === 'ai' && msg.citations && msg.citations.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1 max-w-[94%]">
                {msg.citations.map((cite, idx) => (
                  <span
                    key={`${msg.id}-c-${idx}`}
                    className="px-1.5 py-0.5 rounded-[2px] text-[9px] font-mono uppercase"
                    style={{
                      backgroundColor: 'rgba(44, 224, 232, 0.08)',
                      border: '1px solid rgba(44, 224, 232, 0.28)',
                      color: 'var(--accent-cyan)',
                    }}
                  >
                    {cite}
                  </span>
                ))}
              </div>
            )}

            {/* One-Click Action Chips */}
            {msg.sender === 'ai' && msg.actions && msg.actions.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[94%]">
                {msg.actions.map((action) => (
                  <button
                    key={`${msg.id}-${action.id}`}
                    type="button"
                    onClick={() => executeCopilotAction(action)}
                    className="px-2 py-1 rounded-[3px] text-[10px] font-mono font-semibold cursor-pointer transition-colors hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--accent-cyan)',
                      color: 'var(--accent-cyan)',
                    }}
                  >
                    &rarr; {action.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        className="p-2.5 border-t flex items-center gap-2"
        style={{ borderColor: 'var(--border-subtle)' }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Best exit? Shortest wait?"
          className="flex-1 px-2.5 py-1.5 rounded-[3px] text-xs cs-surface-alt"
          aria-label="Message assistant"
        />
        <button
          type="submit"
          aria-label="Send message"
          className="h-8 w-8 rounded-[3px] flex items-center justify-center text-white cursor-pointer"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        >
          <Send size={13} />
        </button>
      </form>
    </div>
  );
}
