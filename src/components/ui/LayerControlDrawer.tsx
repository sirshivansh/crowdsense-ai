import {
  ArrowDown,
  ChevronDown,
  ChevronUp,
  Layers,
  MessageSquare,
  Orbit,
  RotateCcw,
} from 'lucide-react';
import { LayerVisibility, useScrollStore } from '../../store/useScrollStore';
import { useCrowdStore } from '../../store/useCrowdStore';
import { getDensityColor } from '../../stadium/constants';

const LAYER_LABELS: Array<{ key: keyof LayerVisibility; code: string; label: string }> = [
  { key: 'exterior', code: 'L0', label: 'Exterior' },
  { key: 'bowl', code: 'L1', label: 'Bowl' },
  { key: 'concourse', code: 'L2', label: 'Concourse' },
  { key: 'gates', code: 'L3', label: 'Gates' },
  { key: 'overlay', code: 'L4', label: 'Overlay' },
];

/**
 * Unified, single-row non-overlapping bottom telemetry bar for Scenes 01–06.
 * Combines live venue KPIs, collapsible Layers & Orbit drawer, Next Scene trigger,
 * and docked Ask Ops Bot trigger so nothing ever collides at the bottom edge.
 */
export function LayerControlDrawer() {
  const dockExpanded = useScrollStore((s) => s.dockExpanded);
  const setDockExpanded = useScrollStore((s) => s.setDockExpanded);
  const layers = useScrollStore((s) => s.layers);
  const toggleLayer = useScrollStore((s) => s.toggleLayer);
  const explodeOverride = useScrollStore((s) => s.explodeOverride);
  const setExplodeOverride = useScrollStore((s) => s.setExplodeOverride);
  const freeOrbit = useScrollStore((s) => s.freeOrbit);
  const setFreeOrbit = useScrollStore((s) => s.setFreeOrbit);
  const resetLayers = useScrollStore((s) => s.resetLayers);
  const activeScene = useScrollStore((s) => s.activeScene);
  const scrollToScene = useScrollStore((s) => s.scrollToScene);
  const chatOpen = useScrollStore((s) => s.chatOpen);
  const setChatOpen = useScrollStore((s) => s.setChatOpen);

  const venueName = useCrowdStore((s) => s.venueName);
  const attendance = useCrowdStore((s) => s.attendance);
  const capacity = useCrowdStore((s) => s.capacity);
  const zones = useCrowdStore((s) => s.zones);
  const mode = useCrowdStore((s) => s.mode);

  // Scene 07 Dashboard owns the full viewport and renders its own compact docked Ask Ops Bot pill
  if (activeScene === 6) return null;

  const avgDensity = zones.reduce((s, z) => s + z.density, 0) / (zones.length || 1);

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 pointer-events-none">
      {/* Upward-expanding Layers & Orbit panel */}
      {dockExpanded && (
        <div className="px-3 sm:px-6 pb-2 flex justify-center pointer-events-auto">
          <div className="cs-panel rounded-[4px] px-3.5 py-2.5 flex flex-wrap items-center justify-center gap-2.5 max-w-full">
            <div className="flex flex-wrap items-center justify-center gap-1">
              {LAYER_LABELS.map(({ key, code, label }) => {
                const active = layers[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleLayer(key)}
                    className="px-2 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold whitespace-nowrap transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-glow)' : 'transparent',
                      border: `1px solid ${active ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                      color: active ? 'var(--accent-cyan)' : 'var(--text-muted)',
                    }}
                  >
                    {code} {label}
                  </button>
                );
              })}
            </div>

            <div className="h-4 w-px hidden sm:block" style={{ backgroundColor: 'var(--border-subtle)' }} />

            <label
              className="flex items-center gap-2 text-[10px] font-mono uppercase whitespace-nowrap"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>Roof Lift</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={explodeOverride ?? 0}
                onChange={(e) => setExplodeOverride(Number(e.target.value))}
                className="w-20 accent-cyan-400 cursor-pointer"
                aria-label="Exploded roof lift override"
              />
            </label>

            <button
              type="button"
              onClick={() => setFreeOrbit(!freeOrbit)}
              className="px-2.5 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
              style={{
                backgroundColor: freeOrbit ? 'var(--accent-glow)' : 'transparent',
                border: `1px solid ${freeOrbit ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                color: freeOrbit ? 'var(--accent-cyan)' : 'var(--text-secondary)',
              }}
            >
              <Orbit size={11} />
              <span>{freeOrbit ? 'Orbit On' : 'Free Orbit'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                resetLayers();
                setFreeOrbit(false);
              }}
              className="px-2 py-1 rounded-[3px] text-[10px] font-mono uppercase flex items-center gap-1 whitespace-nowrap cursor-pointer"
              style={{ color: 'var(--text-muted)', border: '1px solid var(--border-subtle)' }}
            >
              <RotateCcw size={10} />
              <span>Auto</span>
            </button>
          </div>
        </div>
      )}

      {/* Single fixed bottom telemetry strip */}
      <div
        className="pointer-events-auto h-12 px-3 sm:px-6 flex items-center justify-between gap-2 border-t"
        style={{
          backgroundColor: 'var(--bg-glass)',
          borderColor: mode === 'emergency' ? 'rgba(242, 84, 91, 0.55)' : 'var(--border-subtle)',
        }}
      >
        {/* Left: Compact Telemetry Readout */}
        <div className="hidden sm:flex items-center gap-4 text-[11px] font-mono-num min-w-0">
          <div className="truncate">
            <span className="uppercase mr-1.5" style={{ color: 'var(--text-muted)' }}>Venue</span>
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{venueName}</span>
          </div>
          <div className="hidden md:block">
            <span className="uppercase mr-1.5" style={{ color: 'var(--text-muted)' }}>Occ (Sim)</span>
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {attendance.toLocaleString()}/{capacity.toLocaleString()}
            </span>
          </div>
          <div>
            <span className="uppercase mr-1.5" style={{ color: 'var(--text-muted)' }}>Avg</span>
            <span className="font-semibold" style={{ color: getDensityColor(avgDensity) }}>
              {Math.round(avgDensity * 100)}%
            </span>
          </div>
        </div>

        {/* Center: Layers & Orbit toggle */}
        <button
          type="button"
          onClick={() => setDockExpanded(!dockExpanded)}
          aria-expanded={dockExpanded}
          className="h-7 px-2.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold tracking-wider flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
          style={{
            backgroundColor: dockExpanded ? 'var(--accent-glow)' : 'var(--bg-surface-alt)',
            border: `1px solid ${dockExpanded ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
            color: dockExpanded ? 'var(--accent-cyan)' : 'var(--text-secondary)',
          }}
        >
          <Layers size={11} style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
          <span>Layers &amp; Orbit</span>
          {dockExpanded ? <ChevronDown size={11} /> : <ChevronUp size={11} />}
        </button>

        {/* Right: Next Chapter + Docked Ask Ops Bot */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => scrollToScene(Math.min(6, activeScene + 1))}
            className="h-7 px-2.5 rounded-[3px] text-[10px] font-mono uppercase tracking-wider flex items-center gap-1 whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-alt)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <span className="hidden xs:inline">{activeScene === 5 ? 'Command' : 'Next'}</span>
            <ArrowDown size={11} style={{ color: 'var(--accent-cyan)' }} />
          </button>

          <button
            type="button"
            onClick={() => setChatOpen(!chatOpen)}
            aria-label="Toggle stadium operations assistant"
            className="h-7 px-2.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold tracking-wider flex items-center gap-1.5 text-white whitespace-nowrap cursor-pointer"
            style={{ backgroundColor: mode === 'emergency' ? '#c9333c' : 'var(--accent-primary)' }}
          >
            <MessageSquare size={11} />
            <span>Ask Ops Bot</span>
          </button>
        </div>
      </div>
    </div>
  );
}
