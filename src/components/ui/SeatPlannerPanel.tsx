import { useState } from 'react';
import {
  Accessibility,
  BookmarkPlus,
  Clock,
  Compass,
  Flag,
  GitBranch,
  MapPin,
  RefreshCw,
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

export function SeatPlannerPanel() {
  const venueId = useCrowdStore((s) => s.venueId);
  const mode = useCrowdStore((s) => s.mode);
  const selectedSeat = useCrowdStore((s) => s.selectedSeat);
  const destinationId = useCrowdStore((s) => s.destinationId);
  const waypointId = useCrowdStore((s) => s.waypointId);
  const routeProfile = useCrowdStore((s) => s.routeProfile);
  const departureOffsetMin = useCrowdStore((s) => s.departureOffsetMin);
  const stepFreeOnly = useCrowdStore((s) => s.stepFreeOnly);
  const groupSize = useCrowdStore((s) => s.groupSize);
  const wheelchairCompanion = useCrowdStore((s) => s.wheelchairCompanion);
  const followThroughEnabled = useCrowdStore((s) => s.followThroughEnabled);
  const gateLoadBalance = useCrowdStore((s) => s.gateLoadBalance);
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

  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const isEmergency = mode === 'emergency';
  const activeRoute = plannedRoutes[routeProfile];
  const maxEta = Math.max(1, ...departureWindows.map((w) => w.etaSec));

  const handleSave = async () => {
    const saved = await saveCurrentPlan();
    setSavedNotice(`Saved (${saved.storedIn})`);
    window.setTimeout(() => setSavedNotice(null), 2600);
  };

  return (
    <div className="cs-surface rounded-[4px] p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center gap-2">
          <Compass size={15} style={{ color: 'var(--accent-cyan)' }} />
          <h3 className="font-display text-sm font-bold uppercase tracking-wide">
            Seat-to-Destination Planner
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            className="px-2 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1 cursor-pointer cs-surface-alt"
            style={{ color: savedNotice ? '#18c98f' : 'var(--text-secondary)' }}
          >
            <BookmarkPlus size={11} />
            <span>{savedNotice || 'Save Plan'}</span>
          </button>
          <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            TIME-DEPENDENT · SIM
          </span>
        </div>
      </div>

      {/* Emergency Override Notice */}
      {isEmergency && (
        <div
          className="px-3 py-2 rounded-[3px] text-[11px] font-mono flex items-center gap-2"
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

      {/* Quick Seat Preset Chips */}
      <div>
        <div className="text-[10px] font-mono uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-muted)' }}>
          Quick Seat Presets (or click any 3D / CAD sector)
        </div>
        <div className="flex flex-wrap gap-1.5">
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
                className="px-2 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold cursor-pointer transition-colors"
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
      </div>

      {/* Seat-Level Coordinate Controls (Row / Seat / Tier / Group / Accessibility) */}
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
          <span className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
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
          <span className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
            Seat # (Aisle 1/12/24)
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
                {n === 1 ? 'Solo (1)' : `${n} seats together`}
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
            <Sparkles size={10} /> 1-Stop Waypoint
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
                Stop: {w.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Accessibility + Closed-Loop Congestion Follow-Through Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStepFreeOnly(!stepFreeOnly)}
          className="px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: stepFreeOnly ? 'rgba(245, 166, 35, 0.16)' : 'var(--bg-surface-alt)',
            border: `1px solid ${stepFreeOnly ? '#f5a623' : 'var(--border-subtle)'}`,
            color: stepFreeOnly ? '#f5a623' : 'var(--text-secondary)',
          }}
        >
          <Accessibility size={12} />
          <span>{stepFreeOnly ? 'Step-Free ON' : 'Step-Free Only'}</span>
        </button>

        <button
          type="button"
          onClick={() => setWheelchairCompanion(!wheelchairCompanion)}
          className="px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: wheelchairCompanion ? 'rgba(44, 224, 232, 0.14)' : 'var(--bg-surface-alt)',
            border: `1px solid ${wheelchairCompanion ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
            color: wheelchairCompanion ? 'var(--accent-cyan)' : 'var(--text-secondary)',
          }}
        >
          <Users size={12} />
          <span>{wheelchairCompanion ? 'Wheelchair Companion ON' : 'Wheelchair Companion'}</span>
        </button>

        <button
          type="button"
          onClick={() => setFollowThroughEnabled(!followThroughEnabled)}
          className="px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: followThroughEnabled ? 'rgba(242, 84, 91, 0.15)' : 'var(--bg-surface-alt)',
            border: `1px solid ${followThroughEnabled ? '#f2545b' : 'var(--border-subtle)'}`,
            color: followThroughEnabled ? '#f2545b' : 'var(--text-secondary)',
          }}
        >
          <GitBranch size={12} />
          <span>{followThroughEnabled ? 'Simulate Crowd Follow-Through: ON' : 'Simulate Crowd Follow-Through'}</span>
        </button>

        <button
          type="button"
          onClick={triggerFollowThroughPulse}
          className="px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold flex items-center gap-1 cursor-pointer cs-surface-alt"
          style={{ color: 'var(--text-secondary)' }}
          title="Push one crowd wave down the active route to test secondary jams"
        >
          <RefreshCw size={11} />
          <span>Pulse Wave</span>
        </button>
      </div>

      {/* Multi-Gate Load Balancing Split Recommendation */}
      {gateLoadBalance.length === 2 && (
        <div
          className="p-3 rounded-[4px] space-y-2"
          style={{ backgroundColor: 'var(--bg-surface-alt)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Multi-Gate Load Balance (Capacity-Aware Split)
            </span>
            <span style={{ color: 'var(--accent-cyan)' }}>
              {gateLoadBalance[0].sharePct}% {gateLoadBalance[0].label.split(' ')[0]} {gateLoadBalance[0].label.split(' ')[1]} ·{' '}
              {gateLoadBalance[1].sharePct}% {gateLoadBalance[1].label.split(' ')[0]} {gateLoadBalance[1].label.split(' ')[1]}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-[2px] overflow-hidden flex">
            <div
              className="h-full transition-all"
              style={{
                width: `${gateLoadBalance[0].sharePct}%`,
                backgroundColor: gateLoadBalance[0].blocked ? '#475569' : getDensityColor(gateLoadBalance[0].densityPct / 100),
              }}
            />
            <div
              className="h-full transition-all"
              style={{
                width: `${gateLoadBalance[1].sharePct}%`,
                backgroundColor: gateLoadBalance[1].blocked ? '#475569' : '#2ce0e8',
              }}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
            {gateLoadBalance.map((g) => (
              <span key={g.gateId}>
                {g.label}: {g.blocked ? 'BLOCKED' : `${g.densityPct}% load (${g.headroomPct}% headroom)`} · Cap {g.capacity.toLocaleString()}/hr
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Multi-Option Route Comparison Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {PROFILE_META.map(({ id, label, accent }) => {
          const r = plannedRoutes[id];
          const isSelected = routeProfile === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setRouteProfile(id)}
              className="text-left p-3 rounded-[4px] transition-colors cursor-pointer"
              style={{
                backgroundColor: isSelected ? 'var(--bg-surface-alt)' : 'transparent',
                border: `1px solid ${isSelected ? accent : 'var(--border-subtle)'}`,
                borderLeftWidth: isSelected ? '3px' : '1px',
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-mono uppercase font-bold" style={{ color: accent }}>
                  {label}
                </span>
                {r?.stepFree && (
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-[2px]" style={{ backgroundColor: 'rgba(245,166,35,0.14)', color: '#f5a623' }}>
                    Step-Free
                  </span>
                )}
              </div>
              {r ? (
                <>
                  <div className="flex items-baseline justify-between font-mono-num">
                    <span className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                      {r.etaMin}m
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {r.totalDistMeters}m · Peak <strong style={{ color: getDensityColor(r.peakDensityPct / 100) }}>{r.peakDensityPct}%</strong>
                    </span>
                  </div>
                  {typeof r.seatEgressSec === 'number' && r.seatEgressSec > 0 && (
                    <div className="text-[9px] font-mono mt-0.5" style={{ color: 'var(--accent-cyan)' }}>
                      Incl. +{r.seatEgressSec}s row/vomitory egress
                    </div>
                  )}
                  <p className="mt-1 text-[10px] leading-snug line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                    {r.explanation}
                  </p>
                </>
              ) : (
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Unavailable</div>
              )}
            </button>
          );
        })}
      </div>

      {/* Best Time to Leave (Time-Dependent Dijkstra + WRC Forecast) */}
      {departureWindows.length > 0 && (
        <div className="pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Clock size={12} style={{ color: 'var(--accent-cyan)' }} />
              <span>Best Time to Leave (Time-Dependent Dijkstra)</span>
            </div>
            {bestDepartureWindow && (
              <span className="text-[10px] font-mono uppercase" style={{ color: '#18c98f' }}>
                BEST: {bestDepartureWindow.offsetMin === 0 ? 'NOW' : `+${bestDepartureWindow.offsetMin}m`}
                {bestDepartureWindow.timeSavedSec > 10
                  ? ` · SAVES ${Math.round((bestDepartureWindow.timeSavedSec / 60) * 10) / 10}m`
                  : ''}
              </span>
            )}
          </div>

          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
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
                  <div className="w-full h-10 flex items-end rounded-[2px] p-0.5" style={{ backgroundColor: 'rgba(148,163,184,0.08)' }}>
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

      {/* Active Route Segment Summary */}
      {activeRoute && (
        <div className="text-[10px] font-mono flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
          <span>
            {activeRoute.segments.length} segments · {activeRoute.totalDistMeters}m · {activeRoute.calcTimeMs}ms compute
          </span>
          <span>
            {activeRoute.seatEgressLabel || 'Hover route segments on 3D / CAD map for telemetry'}
          </span>
        </div>
      )}
    </div>
  );
}
