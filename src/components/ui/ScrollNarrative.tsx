import { Play, ShieldAlert, Route } from 'lucide-react';
import { VENUES, useCrowdStore } from '../../store/useCrowdStore';
import { useScrollStore } from '../../store/useScrollStore';
import { getDensityColor, getDensityLabel } from '../../stadium/constants';

/**
 * Editorial left-docked narrative rail backed by a subtle atmospheric scrim (.cs-left-scrim).
 * Leaves the entire right viewport open for the 3D stadium on desktop/tablet; shifts softly
 * toward the bottom above the single h-12 bottom bar on narrow mobile viewports.
 */
export function ScrollNarrative() {
  const venueId = useCrowdStore((s) => s.venueId);
  const zones = useCrowdStore((s) => s.zones);
  const waitTimes = useCrowdStore((s) => s.waitTimes);
  const prediction = useCrowdStore((s) => s.prediction);
  const mode = useCrowdStore((s) => s.mode);
  const status = useCrowdStore((s) => s.status);
  const blockedZones = useCrowdStore((s) => s.blockedZones);
  const setVenue = useCrowdStore((s) => s.setVenue);
  const startSimulation = useCrowdStore((s) => s.startSimulation);
  const toggleEmergency = useCrowdStore((s) => s.toggleEmergency);
  const scrollToScene = useScrollStore((s) => s.scrollToScene);
  const setActiveDashTab = useScrollStore((s) => s.setActiveDashTab);

  const clearCount = zones.filter((z) => z.density < 0.45).length;
  const modCount = zones.filter((z) => z.density >= 0.45 && z.density < 0.75).length;
  const highCount = zones.filter((z) => z.density >= 0.75).length;
  const gateA = zones.find((z) => z.id === 'gate_a');
  const gateB = zones.find((z) => z.id === 'gate_b');
  const isEmergency = mode === 'emergency';
  const blockedSet = new Set(blockedZones);

  const riskZones = [...zones]
    .filter((z) => !blockedSet.has(z.id))
    .sort((a, b) => b.density - a.density)
    .slice(0, 3);

  return (
    <div className="relative z-10 pointer-events-none">
      {/* Persistent left-docked / mobile-bottom atmospheric scrim so text never clashes with 3D ribs */}
      <div className="cs-left-scrim fixed inset-0 pointer-events-none -z-10" aria-hidden="true" />

      {/* SCENE 01: HERO — THE STADIUM REVEAL */}
      <section
        id="scene-hero"
        className="min-h-[104vh] flex flex-col justify-end md:justify-center px-5 sm:px-10 pt-20 pb-20 md:pb-24"
      >
        <div className="max-w-md pointer-events-auto cs-hero-shadow">
          <p
            className="text-[11px] font-mono uppercase tracking-[0.14em] mb-2.5 font-semibold"
            style={{ color: 'var(--accent-cyan)' }}
          >
            01 // Stadium Digital Twin · Simulated
          </p>
          <h1
            className="font-display font-bold tracking-tight leading-[0.98]"
            style={{
              fontSize: 'clamp(2.5rem, 5.4vw, 4.25rem)',
              color: 'var(--text-primary)',
              textWrap: 'balance',
            }}
          >
            CrowdSense <span style={{ color: 'var(--accent-cyan)' }}>AI</span>
          </h1>
          <p
            className="mt-3 text-base sm:text-lg font-medium leading-snug max-w-sm"
            style={{ color: 'var(--text-primary)', opacity: 0.9 }}
          >
            Precision stadium operations, live congestion intelligence, and safe-route orchestration.
          </p>
          <p
            className="mt-2.5 text-[11px] font-mono uppercase tracking-[0.18em] font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            Predict · Prevent · Protect
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => scrollToScene(6)}
              className="px-4 py-2 rounded-[4px] text-xs font-mono uppercase tracking-wider font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Open Command Center
            </button>
            <button
              type="button"
              onClick={() => {
                if (status !== 'running') startSimulation();
                scrollToScene(2);
              }}
              className="px-3.5 py-2 rounded-[4px] text-xs font-mono uppercase tracking-wider font-semibold flex items-center gap-1.5 cs-panel cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <Play size={12} style={{ color: 'var(--accent-cyan)' }} />
              <span>{status === 'running' ? 'View Live Crowd' : 'Start Demo Sim'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* SCENE 02: EXTERIOR -> STADIUM BOWL */}
      <section
        id="scene-approach"
        className="min-h-[100vh] flex flex-col justify-end md:justify-center px-5 sm:px-10 pt-20 pb-20 md:pb-24"
      >
        <div className="max-w-sm pointer-events-auto">
          <p
            className="text-[11px] font-mono uppercase tracking-[0.14em] mb-2"
            style={{ color: 'var(--accent-cyan)' }}
          >
            02 // Architectural Reveal
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
            Exterior Ribs Into the Open Bowl
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            48 brushed-titanium fins and cantilevered roof trusses lift cleanly away to expose the
            three-tier bowl, pitch apron, and live sector telemetry.
          </p>

          <div className="mt-5 pt-3.5 border-t max-w-xs" style={{ borderColor: 'var(--border-subtle)' }}>
            <label
              className="text-[10px] font-mono uppercase tracking-wider block mb-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              Active Venue Preset
            </label>
            <select
              value={venueId}
              onChange={(e) => setVenue(e.target.value)}
              className="w-full px-3 py-2 rounded-[4px] text-xs font-medium cs-surface-alt cursor-pointer"
              aria-label="Select venue preset"
            >
              {VENUES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({(v.capacity / 1000).toFixed(0)}k capacity)
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* SCENE 03: CROWD INTELLIGENCE */}
      <section
        id="scene-crowd"
        className="min-h-[100vh] flex flex-col justify-end md:justify-center px-5 sm:px-10 pt-20 pb-20 md:pb-24"
      >
        <div className="max-w-xs w-full pointer-events-auto">
          <p
            className="text-[11px] font-mono uppercase tracking-[0.14em] mb-1.5"
            style={{ color: 'var(--accent-cyan)' }}
          >
            03 // Crowd Intelligence · Sim
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
            Live Zone Density
          </h2>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Translucent tier heat-arcs and seated density clusters mirror the real-time simulator
            state across all six stadium sectors.
          </p>

          <div className="mt-4 space-y-1.5 text-xs font-mono-num">
            <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-[1px]" style={{ backgroundColor: '#18c98f' }} />
                CLEAR &lt; 45%
              </span>
              <span className="font-semibold">{clearCount} zones</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-[1px]" style={{ backgroundColor: '#f5a623' }} />
                MOD 45–74%
              </span>
              <span className="font-semibold">{modCount} zones</span>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-[1px]" style={{ backgroundColor: '#f2545b' }} />
                HIGH &ge; 75%
              </span>
              <span className="font-semibold">{highCount} zones</span>
            </div>
          </div>

          <div
            className="mt-3 pt-2.5 border-t text-[11px] font-mono flex justify-between gap-2"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <span>WRC TREND</span>
            <span className="font-semibold text-right" style={{ color: 'var(--text-primary)' }}>
              {prediction.message}
            </span>
          </div>
        </div>
      </section>

      {/* SCENE 04: CONCOURSE & FACILITIES */}
      <section
        id="scene-concourse"
        className="min-h-[100vh] flex flex-col justify-end md:justify-center px-5 sm:px-10 pt-20 pb-20 md:pb-24"
      >
        <div className="max-w-xs w-full pointer-events-auto">
          <p
            className="text-[11px] font-mono uppercase tracking-[0.14em] mb-1.5"
            style={{ color: 'var(--accent-cyan)' }}
          >
            04 // Concourse &amp; Facilities · Sim
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
            Interior Flow &amp; Waits
          </h2>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Cutaway circulation decks monitor Food Court, North Restrooms, and Merch Stand queue
            pressure in real time.
          </p>

          <div className="mt-4 divide-y border-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {waitTimes.map((item) => {
              const color = item.time >= 18 ? '#f2545b' : item.time >= 10 ? '#f5a623' : '#18c98f';
              return (
                <div key={item.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{item.name}</span>
                  <span className="font-mono-num font-bold" style={{ color }}>
                    {item.time} MIN
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SCENE 05: ENTRY GATES & CROWD FLOW */}
      <section
        id="scene-gates"
        className="min-h-[100vh] flex flex-col justify-end md:justify-center px-5 sm:px-10 pt-20 pb-20 md:pb-24"
      >
        <div className="max-w-xs w-full pointer-events-auto">
          <p
            className="text-[11px] font-mono uppercase tracking-[0.14em] mb-1.5"
            style={{ color: 'var(--accent-cyan)' }}
          >
            05 // Entry Gates &amp; Flow · Sim
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
            Gate Operations &amp; Inflow
          </h2>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Directional ground lanes track turnstile queues at Gate A and Gate B with instant
            evacuation inversion.
          </p>

          <div className="mt-4 space-y-2.5">
            {[gateA, gateB].map(
              (gate) =>
                gate && (
                  <div
                    key={gate.id}
                    className="py-2.5 px-3 rounded-[4px] cs-panel"
                    style={{
                      borderLeftWidth: '3px',
                      borderLeftColor: isEmergency ? '#18c98f' : getDensityColor(gate.density),
                    }}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold">{gate.name}</span>
                      <span
                        className="text-[10px] font-mono uppercase font-semibold"
                        style={{ color: isEmergency ? '#18c98f' : getDensityColor(gate.density) }}
                      >
                        {isEmergency ? 'EVAC EXIT' : 'OPEN'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                      <span>Density: <strong style={{ color: 'var(--text-primary)' }}>{Math.round(gate.density * 100)}%</strong></span>
                      <span>Flow: <strong style={{ color: 'var(--text-primary)' }}>{Math.round(3200 - gate.density * 1400).toLocaleString()}/hr</strong></span>
                    </div>
                  </div>
                )
            )}
          </div>
        </div>
      </section>

      {/* SCENE 06: AI PREDICTION & EMERGENCY */}
      <section
        id="scene-emergency"
        className="min-h-[106vh] flex flex-col justify-end md:justify-center px-5 sm:px-10 pt-20 pb-20 md:pb-24"
      >
        <div className="max-w-sm w-full pointer-events-auto">
          <p
            className="text-[11px] font-mono uppercase tracking-[0.14em] mb-1.5"
            style={{ color: isEmergency ? '#f2545b' : 'var(--accent-cyan)' }}
          >
            06 // AI Prediction &amp; Emergency
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
            {isEmergency ? 'Evacuation Active' : 'Forecast & Safe Routing'}
          </h2>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {isEmergency
              ? 'Food Court and Restrooms N are blocked. Non-negative Dijkstra routing steers flow exclusively toward Gate A and Gate B.'
              : 'Weighted Rate of Change (WRC) forecasts surface rising bottlenecks before thresholds breach.'}
          </p>

          <div className="mt-4 divide-y border-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {riskZones.map((z) => (
              <div key={z.id} className="flex items-center justify-between py-2 text-xs">
                <span className="font-medium">{z.name}</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{ color: getDensityColor(z.density, blockedSet.has(z.id)) }}
                >
                  {Math.round(z.density * 100)}% · {getDensityLabel(z.density, blockedSet.has(z.id))}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleEmergency}
              className="px-3.5 py-2 rounded-[4px] text-[11px] font-mono uppercase font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: isEmergency ? '#c9333c' : 'rgba(242, 84, 91, 0.14)',
                border: '1px solid rgba(242, 84, 91, 0.5)',
                color: isEmergency ? '#ffffff' : 'var(--status-high)',
              }}
            >
              <ShieldAlert size={13} />
              <span>{isEmergency ? 'End Emergency' : 'Trigger Evac (Sim)'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveDashTab('planner');
                scrollToScene(6);
              }}
              className="px-3.5 py-2 rounded-[4px] text-[11px] font-mono uppercase font-semibold flex items-center gap-1.5 cs-panel cursor-pointer"
            >
              <Route size={13} style={{ color: 'var(--accent-cyan)' }} />
              <span>Plot Route</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
