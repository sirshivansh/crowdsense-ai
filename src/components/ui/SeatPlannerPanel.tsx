import { type ReactNode, useState } from 'react';
import {
  Accessibility,
  ArrowUpRight,
  BookmarkPlus,
  Clock,
  Compass,
  Flag,
  GitBranch,
  MapPin,
  RefreshCw,
  Route,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  DESTINATIONS,
  SEAT_PRESETS,
  WAYPOINTS,
  buildSeatFromSector,
  type DestinationId,
  type RouteProfile,
  type SeatTier,
  type WaypointId,
} from '../../algorithms/seatPlanner';
import { useCrowdStore } from '../../store/useCrowdStore';
import { getDensityColor } from '../../stadium/constants';

const PROFILE_META: Array<{ id: RouteProfile; label: string; accent: string }> = [
  { id: 'fastest', label: 'Fastest', accent: '#2ce0e8' },
  { id: 'least_crowded', label: 'Least Crowded', accent: '#18c98f' },
  { id: 'accessible', label: 'Accessible', accent: '#f5a623' },
];

const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'M', 'P'];

export function GateLoadBalanceCard() {
  const gateLoadBalance = useCrowdStore((s) => s.gateLoadBalance);
  if (gateLoadBalance.length !== 2) return null;

  const [gateA, gateB] = gateLoadBalance;
  const labelA = gateA.label.split(' ').slice(0, 2).join(' ');
  const labelB = gateB.label.split(' ').slice(0, 2).join(' ');

  return (
    <div className="cs-surface rounded-[4px] p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
            Capacity-Aware Exit Split
          </p>
          <h3 className="font-display text-base font-bold uppercase tracking-wide mt-0.5">
            Multi-Gate Load Balance
          </h3>
        </div>
        <div className="font-mono-num text-sm font-bold" style={{ color: 'var(--accent-cyan)' }}>
          {gateA.sharePct}% {labelA} &middot; {gateB.sharePct}% {labelB}
        </div>
      </div>

      <div className="w-full h-3 rounded-[2px] overflow-hidden flex border" style={{ borderColor: 'var(--border-subtle)' }}>
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${gateA.sharePct}%`,
            backgroundColor: gateA.blocked ? '#475569' : getDensityColor(gateA.densityPct / 100),
          }}
        />
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${gateB.sharePct}%`,
            backgroundColor: gateB.blocked ? '#475569' : '#2ce0e8',
          }}
        />
      </div>

      <div className="flex flex-wrap justify-between gap-3 text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
        {gateLoadBalance.map((g) => (
          <span key={g.gateId}>
            <strong style={{ color: 'var(--text-primary)' }}>{g.label}:</strong>{' '}
            {g.blocked ? 'BLOCKED' : `${g.densityPct}% load (${g.headroomPct}% headroom)`} &middot; Cap{' '}
            {g.capacity.toLocaleString()}/hr
          </span>
        ))}
      </div>
    </div>
  );
}

interface SeatPlannerPanelProps {
  cadSlot?: ReactNode;
  onInspect3D?: () => void;
}

export function SeatPlannerPanel({ cadSlot, onInspect3D }: SeatPlannerPanelProps) {
  const venueId = useCrowdStore((s) => s.venueId);
  const mode = useCrowdStore((s) => s.mode);
  const zones = useCrowdStore((s) => s.zones);
  const activeLegacyRoute = useCrowdStore((s) => s.activeRoute);
  const selectedSeat = useCrowdStore((s) => s.selectedSeat);
  const destinationId = useCrowdStore((s) => s.destinationId);
  const waypointId = useCrowdStore((s) => s.waypointId);
  const routeProfile = useCrowdStore((s) => s.routeProfile);
  const departureOffsetMin = useCrowdStore((s) => s.departureOffsetMin);
  const stepFreeOnly = useCrowdStore((s) => s.stepFreeOnly);
  const groupSize = useCrowdStore((s) => s.groupSize);
  const wheelchairCompanion = useCrowdStore((s) => s.wheelchairCompanion);
  const followThroughEnabled = useCrowdStore((s) => s.followThroughEnabled);
  const plannedRoutes = useCrowdStore((s) => s.plannedRoutes);
  const departureWindows = useCrowdStore((s) => s.departureWindows);
  const bestDepartureWindow = useCrowdStore((s) => s.bestDepartureWindow);

  const selectSeat = useCrowdStore((s) => s.selectSeat);
  const setDestinationId = useCrowdStore((s) => s.setDestinationId);
  const setWaypointId = useCrowdStore((s) => s.setWaypointId);
  const setRouteProfile = useCrowdStore((s) => s.setRouteProfile);
  const setDepartureOffsetMin = useCrowdStore((s) => s.setDepartureOffsetMin);
  const setStepFreeOnly = useCrowdStore((s) => s.setStepFreeOnly);
  const setGroupSize = useCrowdStore((s) => s.setGroupSize);
  const setWheelchairCompanion = useCrowdStore((s) => s.setWheelchairCompanion);
  const setFollowThroughEnabled = useCrowdStore((s) => s.setFollowThroughEnabled);
  const triggerFollowThroughPulse = useCrowdStore((s) => s.triggerFollowThroughPulse);
  const saveCurrentPlan = useCrowdStore((s) => s.saveCurrentPlan);
  const plotRoute = useCrowdStore((s) => s.plotRoute);
  const clearRoute = useCrowdStore((s) => s.clearRoute);

  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [quickMode, setQuickMode] = useState(false);
  const [quickStart, setQuickStart] = useState('section_101');
  const [quickEnd, setQuickEnd] = useState('gate_a');

  const isEmergency = mode === 'emergency';
  const activeRoute = plannedRoutes[routeProfile];
  const maxEta = Math.max(1, ...departureWindows.map((w) => w.etaSec));

  const handleSave = async () => {
    const saved = await saveCurrentPlan();
    setSavedNotice(`Saved (${saved.storedIn})`);
    window.setTimeout(() => setSavedNotice(null), 2600);
  };

  return (
    <div className="space-y-5">
      {/* Compact 2-Row Control Bar */}
      <div className="cs-surface rounded-[4px] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2.5">
            <Compass size={16} style={{ color: 'var(--accent-cyan)' }} />
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wide leading-tight">
                {quickMode ? 'Zone-to-Zone Quick Route' : 'Seat-to-Destination Planner'}
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {quickMode
                  ? 'Fast non-negative Dijkstra lookup between any two stadium zones.'
                  : 'Choose a preset, row/seat coordinate, or click any sector on the CAD map.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setQuickMode((v) => !v)}
              className="px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              style={{
                backgroundColor: quickMode ? 'var(--accent-glow)' : 'var(--bg-surface-alt)',
                border: `1px solid ${quickMode ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                color: quickMode ? 'var(--accent-cyan)' : 'var(--text-secondary)',
              }}
            >
              <Route size={11} />
              <span>{quickMode ? 'Back to Seat Planner' : 'Zone-to-Zone Quick Mode'}</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1.5 cursor-pointer cs-surface-alt"
              style={{ color: savedNotice ? '#18c98f' : 'var(--text-secondary)' }}
            >
              <BookmarkPlus size={11} />
              <span>{savedNotice || 'Save Plan'}</span>
            </button>
          </div>
        </div>

        {/* Emergency Override Notice */}
        {isEmergency && (
          <div
            className="px-3.5 py-2 rounded-[3px] text-[11px] font-mono flex items-center gap-2"
            style={{
              backgroundColor: 'rgba(242, 84, 91, 0.14)',
              border: '1px solid rgba(242, 84, 91, 0.5)',
              color: '#f2545b',
            }}
          >
            <ShieldAlert size={13} className="shrink-0" />
            <span>EVAC ACTIVE: Stops ignored — routed to clearest open exit gate. Leave NOW (0m).</span>
          </div>
        )}

        {quickMode ? (
          /* Inline Unified Zone-to-Zone Quick Dijkstra Controls */
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2.5 items-end text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase block" style={{ color: 'var(--text-muted)' }}>
                  Origin Zone
                </span>
                <select
                  value={quickStart}
                  onChange={(e) => setQuickStart(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-[3px] cs-surface-alt"
                  aria-label="Quick route origin"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} ({Math.round(z.density * 100)}%)
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase block" style={{ color: 'var(--text-muted)' }}>
                  Destination Zone
                </span>
                <select
                  value={quickEnd}
                  onChange={(e) => setQuickEnd(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-[3px] cs-surface-alt"
                  aria-label="Quick route destination"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} ({Math.round(z.density * 100)}%)
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => plotRoute(quickStart, quickEnd)}
                className="h-[34px] px-4 rounded-[3px] text-[11px] font-mono uppercase font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <Route size={12} />
                <span>Find Route</span>
              </button>

              {activeLegacyRoute && (
                <button
                  type="button"
                  onClick={clearRoute}
                  className="h-[34px] px-3 rounded-[3px] text-[11px] font-mono uppercase font-semibold cs-surface-alt cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {activeLegacyRoute && (
              <div
                className="px-3.5 py-2.5 rounded-[3px] cs-surface-alt flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-4 font-mono-num">
                  <span>
                    <strong style={{ color: 'var(--text-muted)' }}>ETA:</strong> ~{activeLegacyRoute.minutes} min
                  </span>
                  <span>
                    <strong style={{ color: 'var(--text-muted)' }}>Compute:</strong> {activeLegacyRoute.calcTimeMs} ms
                  </span>
                  <span>
                    <strong style={{ color: 'var(--text-muted)' }}>Crowded avoided:</strong> {activeLegacyRoute.avoidedCount}
                  </span>
                </div>
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {activeLegacyRoute.explanation}
                </span>
              </div>
            )}
          </div>
        ) : (
          /* Row 1: Presets + Toggles | Row 2: Seat Coordinate Inputs */
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {SEAT_PRESETS.map((preset) => {
                  const active =
                    selectedSeat?.sectionId === preset.sectionId &&
                    selectedSeat?.tier === preset.tier &&
                    selectedSeat?.row === preset.row &&
                    selectedSeat?.seat === preset.seat;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        selectSeat(
                          buildSeatFromSector(venueId, preset.sectionId, preset.tier, preset.row, preset.seat, {
                            groupSize,
                            wheelchairCompanion,
                          })
                        )
                      }
                      className="px-2.5 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--accent-glow)' : 'var(--bg-surface-alt)',
                        border: `1px solid ${active ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                        color: active ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStepFreeOnly(!stepFreeOnly)}
                  className="px-2.5 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: stepFreeOnly ? 'rgba(245, 166, 35, 0.16)' : 'var(--bg-surface-alt)',
                    border: `1px solid ${stepFreeOnly ? '#f5a623' : 'var(--border-subtle)'}`,
                    color: stepFreeOnly ? '#f5a623' : 'var(--text-secondary)',
                  }}
                >
                  <Accessibility size={11} />
                  <span>{stepFreeOnly ? 'Step-Free ON' : 'Step-Free'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setWheelchairCompanion(!wheelchairCompanion)}
                  className="px-2.5 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: wheelchairCompanion ? 'rgba(44, 224, 232, 0.14)' : 'var(--bg-surface-alt)',
                    border: `1px solid ${wheelchairCompanion ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                    color: wheelchairCompanion ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                  }}
                >
                  <Users size={11} />
                  <span>{wheelchairCompanion ? 'Wheelchair ON' : 'Wheelchair'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFollowThroughEnabled(!followThroughEnabled)}
                  className="px-2.5 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: followThroughEnabled ? 'rgba(242, 84, 91, 0.15)' : 'var(--bg-surface-alt)',
                    border: `1px solid ${followThroughEnabled ? '#f2545b' : 'var(--border-subtle)'}`,
                    color: followThroughEnabled ? '#f2545b' : 'var(--text-secondary)',
                  }}
                >
                  <GitBranch size={11} />
                  <span>{followThroughEnabled ? 'Follow-Through ON' : 'Follow-Through'}</span>
                </button>

                <button
                  type="button"
                  onClick={triggerFollowThroughPulse}
                  className="px-2.5 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1 cursor-pointer cs-surface-alt"
                  style={{ color: 'var(--text-secondary)' }}
                  title="Push one crowd wave down the active route to test secondary jams"
                >
                  <RefreshCw size={10} />
                  <span>Pulse</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <MapPin size={10} /> Tier
                </span>
                <select
                  value={selectedSeat?.tier || 'Lower'}
                  onChange={(e) =>
                    selectSeat(
                      buildSeatFromSector(
                        venueId,
                        selectedSeat?.sectionId || 'section_101',
                        e.target.value as SeatTier,
                        selectedSeat?.row || 'G',
                        selectedSeat?.seat || 14,
                        { groupSize, wheelchairCompanion }
                      )
                    )
                  }
                  className="w-full px-2 py-1.5 rounded-[3px] cs-surface-alt"
                  aria-label="Seat tier"
                >
                  <option value="Lower">Lower Bowl</option>
                  <option value="Mid">Mid Tier</option>
                  <option value="Upper">Upper Deck</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase block" style={{ color: 'var(--text-muted)' }}>
                  Row
                </span>
                <select
                  value={selectedSeat?.row || 'G'}
                  onChange={(e) =>
                    selectSeat(
                      buildSeatFromSector(
                        venueId,
                        selectedSeat?.sectionId || 'section_101',
                        selectedSeat?.tier || 'Lower',
                        e.target.value,
                        selectedSeat?.seat || 14,
                        { groupSize, wheelchairCompanion }
                      )
                    )
                  }
                  className="w-full px-2 py-1.5 rounded-[3px] cs-surface-alt font-mono"
                  aria-label="Seat row"
                >
                  {ROWS.map((r) => (
                    <option key={r} value={r}>
                      Row {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase block" style={{ color: 'var(--text-muted)' }}>
                  Seat # (1/12/24)
                </span>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={selectedSeat?.seat || 14}
                  onChange={(e) =>
                    selectSeat(
                      buildSeatFromSector(
                        venueId,
                        selectedSeat?.sectionId || 'section_101',
                        selectedSeat?.tier || 'Lower',
                        selectedSeat?.row || 'G',
                        Math.max(1, Math.min(24, Number(e.target.value) || 14)),
                        { groupSize, wheelchairCompanion }
                      )
                    )
                  }
                  className="w-full px-2 py-1.5 rounded-[3px] cs-surface-alt font-mono"
                  aria-label="Seat number"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <Users size={10} /> Group
                </span>
                <select
                  value={groupSize}
                  onChange={(e) => setGroupSize(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-[3px] cs-surface-alt font-mono"
                  aria-label="Group size"
                >
                  {[1, 2, 3, 4, 6, 8].map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? 'Solo (1)' : `${n} together`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <Flag size={10} /> Destination
                </span>
                <select
                  value={destinationId}
                  onChange={(e) => setDestinationId(e.target.value as DestinationId)}
                  disabled={isEmergency}
                  className="w-full px-2 py-1.5 rounded-[3px] cs-surface-alt disabled:opacity-60"
                  aria-label="Select destination"
                >
                  {DESTINATIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <Sparkles size={10} /> 1-Stop
                </span>
                <select
                  value={waypointId || ''}
                  onChange={(e) => setWaypointId((e.target.value || null) as WaypointId | null)}
                  disabled={isEmergency}
                  className="w-full px-2 py-1.5 rounded-[3px] cs-surface-alt disabled:opacity-60"
                  aria-label="Optional waypoint stop"
                >
                  <option value="">Direct (No Stop)</option>
                  {WAYPOINTS.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 2-Column Desktop Split: Left = Route Cards + Best Time to Leave | Right = Live CAD Schematic */}
      <div className={`grid grid-cols-1 ${cadSlot ? 'xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]' : ''} gap-5 items-start`}>
        {/* Left Column */}
        <div className="space-y-4 min-w-0">
          <div className="cs-surface rounded-[4px] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold uppercase tracking-wide">
                Route Options
              </h4>
              <span className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
                TIME-DEPENDENT &middot; SIM
              </span>
            </div>

            <div className="space-y-2.5">
              {PROFILE_META.map(({ id, label, accent }) => {
                const r = plannedRoutes[id];
                const isSelected = routeProfile === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRouteProfile(id)}
                    className="w-full text-left p-3.5 rounded-[4px] transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? 'var(--bg-surface-alt)' : 'transparent',
                      border: `1px solid ${isSelected ? accent : 'var(--border-subtle)'}`,
                      borderLeftWidth: isSelected ? '3px' : '1px',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono uppercase font-bold" style={{ color: accent }}>
                          {label}
                        </span>
                        {r?.stepFree && (
                          <span
                            className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-[2px]"
                            style={{ backgroundColor: 'rgba(245,166,35,0.14)', color: '#f5a623' }}
                          >
                            Step-Free
                          </span>
                        )}
                      </div>
                      {r ? (
                        <div className="flex items-baseline gap-2.5 font-mono-num">
                          <span className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                            {r.etaMin}m
                          </span>
                          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {r.totalDistMeters}m &middot; Pk{' '}
                            <strong style={{ color: getDensityColor(r.peakDensityPct / 100) }}>
                              {r.peakDensityPct}%
                            </strong>
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Unavailable</span>
                      )}
                    </div>

                    {r && (
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                          {r.explanation}
                        </p>
                        {typeof r.seatEgressSec === 'number' && r.seatEgressSec > 0 && (
                          <span className="text-[9px] font-mono shrink-0" style={{ color: 'var(--accent-cyan)' }}>
                            +{r.seatEgressSec}s row egress
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Best Time to Leave */}
          {departureWindows.length > 0 && (
            <div className="cs-surface rounded-[4px] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wide">
                  <Clock size={13} style={{ color: 'var(--accent-cyan)' }} />
                  <span>Best Time to Leave</span>
                </div>
                {bestDepartureWindow && (
                  <span className="text-[10px] font-mono uppercase font-semibold" style={{ color: '#18c98f' }}>
                    BEST: {bestDepartureWindow.offsetMin === 0 ? 'NOW' : `+${bestDepartureWindow.offsetMin}m`}
                    {bestDepartureWindow.timeSavedSec > 10
                      ? ` · SAVES ${Math.round((bestDepartureWindow.timeSavedSec / 60) * 10) / 10}m`
                      : ''}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-5 gap-2">
                {departureWindows.map((win) => {
                  const isSelected = departureOffsetMin === win.offsetMin;
                  const barPct = Math.max(22, Math.min(100, Math.round((win.etaSec / maxEta) * 100)));
                  const barColor = win.isBest ? '#18c98f' : getDensityColor(win.peakDensityPct / 100);
                  return (
                    <button
                      key={win.offsetMin}
                      type="button"
                      onClick={() => setDepartureOffsetMin(win.offsetMin)}
                      className="p-2 rounded-[3px] flex flex-col items-center gap-1 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isSelected ? 'var(--bg-surface-alt)' : 'transparent',
                        border: `1px solid ${win.isBest ? '#18c98f' : isSelected ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      <div className="w-full flex items-center justify-between text-[9px] font-mono">
                        <span className="font-bold">{win.offsetMin === 0 ? 'NOW' : `+${win.offsetMin}m`}</span>
                        {win.isBest ? (
                          <span className="text-[#18c98f] font-bold">BEST</span>
                        ) : win.pathChangedFromNow ? (
                          <span style={{ color: 'var(--accent-cyan)' }}>ALT</span>
                        ) : null}
                      </div>
                      <div className="w-full h-11 flex items-end rounded-[2px] p-0.5" style={{ backgroundColor: 'rgba(148,163,184,0.08)' }}>
                        <div className="w-full rounded-[1px]" style={{ height: `${barPct}%`, backgroundColor: barColor }} />
                      </div>
                      <div className="font-mono-num text-[11px] font-bold" style={{ color: 'var(--text-primary)' }}>
                        {win.etaMin}m
                      </div>
                      <div className="font-mono-num text-[9px]" style={{ color: getDensityColor(win.peakDensityPct / 100) }}>
                        Pk {win.peakDensityPct}%
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Interactive CAD Schematic */}
        {cadSlot && (
          <div className="space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2 px-1">
              <div>
                <h4 className="font-display text-sm font-bold uppercase tracking-wide">
                  Interactive CAD Schematic &amp; Route Overlay
                </h4>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Click any sector wedge to relocate your seat; hover segments for telemetry.
                </p>
              </div>
              {onInspect3D && (
                <button
                  type="button"
                  onClick={onInspect3D}
                  className="px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold cs-surface-alt flex items-center gap-1 shrink-0 cursor-pointer"
                  style={{ color: 'var(--accent-cyan)' }}
                >
                  <span>3D Orbit</span>
                  <ArrowUpRight size={12} />
                </button>
              )}
            </div>

            {cadSlot}

            {activeRoute && (
              <div
                className="cs-surface rounded-[4px] px-4 py-2.5 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2"
                style={{ color: 'var(--text-muted)' }}
              >
                <span>
                  {activeRoute.segments.length} segments &middot; {activeRoute.totalDistMeters}m &middot;{' '}
                  {activeRoute.calcTimeMs}ms compute
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {activeRoute.seatEgressLabel || 'Select a sector or adjust row coordinates'}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
