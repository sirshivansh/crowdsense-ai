import { useMemo, useState } from 'react';
import { routingEngine, useCrowdStore } from '../../store/useCrowdStore';
import {
  STADIUM_GRAPH_NODES,
  buildSeatFromSector,
  waypointIdToNodeId,
  type RouteSegment,
} from '../../algorithms/seatPlanner';
import { getDensityColor, getDensityLabel } from '../../stadium/constants';
import { useScrollStore } from '../../store/useScrollStore';

interface StadiumFallback2DProps {
  reason?: string;
}

interface CalloutPlacement {
  lx: number;
  ly: number;
  ax: number;
  ay: number;
  align: 'start' | 'end' | 'middle';
}

const CALLOUT_POSITIONS: Record<string, CalloutPlacement> = {
  section_101: { lx: 500, ly: 48, ax: 500, ay: 108, align: 'middle' },
  section_205: { lx: 500, ly: 552, ax: 500, ay: 492, align: 'middle' },
  restroom_north: { lx: 186, ly: 84, ax: 312, ay: 146, align: 'end' },
  food_court: { lx: 814, ly: 516, ax: 688, ay: 454, align: 'start' },
  gate_a: { lx: 112, ly: 300, ax: 158, ay: 300, align: 'end' },
  gate_b: { lx: 888, ly: 300, ax: 842, ay: 300, align: 'start' },
};

const SECTOR_WEDGES: Array<{ id: string; a0: number; a1: number }> = [
  { id: 'section_101', a0: -134, a1: -46 },
  { id: 'section_205', a0: 46, a1: 134 },
  { id: 'restroom_north', a0: -176, a1: -136 },
  { id: 'food_court', a0: 4, a1: 44 },
  { id: 'gate_b', a0: -44, a1: -4 },
  { id: 'gate_a', a0: 136, a1: 176 },
];

function arcWedgePath(
  cx: number,
  cy: number,
  rInX: number,
  rInY: number,
  rOutX: number,
  rOutY: number,
  a0Deg: number,
  a1Deg: number
): string {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const steps = 16;
  const outerPts: string[] = [];
  const innerPts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = toRad(a0Deg + ((a1Deg - a0Deg) * i) / steps);
    outerPts.push(`${(cx + Math.cos(a) * rOutX).toFixed(1)},${(cy + Math.sin(a) * rOutY).toFixed(1)}`);
  }
  for (let i = steps; i >= 0; i--) {
    const a = toRad(a0Deg + ((a1Deg - a0Deg) * i) / steps);
    innerPts.push(`${(cx + Math.cos(a) * rInX).toFixed(1)},${(cy + Math.sin(a) * rInY).toFixed(1)}`);
  }
  return `M ${outerPts.join(' L ')} L ${innerPts.join(' L ')} Z`;
}

export function StadiumFallback2D({ reason }: StadiumFallback2DProps) {
  const venueId = useCrowdStore((s) => s.venueId);
  const zones = useCrowdStore((s) => s.zones);
  const blockedZones = useCrowdStore((s) => s.blockedZones);
  const activeRoute = useCrowdStore((s) => s.activeRoute);
  const plannedRoutes = useCrowdStore((s) => s.plannedRoutes);
  const routeProfile = useCrowdStore((s) => s.routeProfile);
  const selectedSeat = useCrowdStore((s) => s.selectedSeat);
  const selectSeat = useCrowdStore((s) => s.selectSeat);
  const mode = useCrowdStore((s) => s.mode);
  const selectedZoneId = useCrowdStore((s) => s.selectedZoneId);
  const selectZone = useCrowdStore((s) => s.selectZone);
  const theme = useScrollStore((s) => s.theme);
  const isDark = theme === 'dark';
  const isEmergency = mode === 'emergency';

  const [hoveredSeg, setHoveredSeg] = useState<{ seg: RouteSegment; mx: number; my: number } | null>(null);

  const blockedSet = new Set(blockedZones);
  const zoneMap = new Map(zones.map((z) => [z.id, z]));
  const activePlanned = plannedRoutes[routeProfile];

  const ribTicks = useMemo(() => {
    const arr: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      arr.push({
        x1: 500 + Math.cos(a) * 358,
        y1: 300 + Math.sin(a) * 214,
        x2: 500 + Math.cos(a) * 372,
        y2: 300 + Math.sin(a) * 223,
      });
    }
    return arr;
  }, []);

  // Build active planned multi-option route polyline + hoverable segments
  const plannedOverlay = useMemo(() => {
    if (!activePlanned || activePlanned.pathIds.length < 2) return null;
    const pts = activePlanned.pathIds
      .map((id) => STADIUM_GRAPH_NODES[id])
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
    if (pts.length < 2) return null;

    const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const segments = activePlanned.segments.map((seg) => {
      const a = STADIUM_GRAPH_NODES[seg.from];
      const b = STADIUM_GRAPH_NODES[seg.to];
      return {
        seg,
        x1: a?.x ?? 500,
        y1: a?.y ?? 300,
        x2: b?.x ?? 500,
        y2: b?.y ?? 300,
        mx: ((a?.x ?? 500) + (b?.x ?? 500)) * 0.5,
        my: ((a?.y ?? 300) + (b?.y ?? 300)) * 0.5,
      };
    });
    const wpNode = activePlanned.waypointId ? STADIUM_GRAPH_NODES[waypointIdToNodeId(activePlanned.waypointId)] : null;
    return {
      d,
      start: pts[0],
      end: pts[pts.length - 1],
      wpNode,
      segments,
      color: activePlanned.entersBlocked
        ? '#f2545b'
        : isEmergency
          ? '#18c98f'
          : routeProfile === 'accessible'
            ? '#f5a623'
            : routeProfile === 'least_crowded'
              ? '#18c98f'
              : '#2ce0e8',
    };
  }, [activePlanned, isEmergency, routeProfile]);

  // Fallback legacy route polyline if no planned seat route active
  const legacyRoutePoints = useMemo(() => {
    if (plannedOverlay || !activeRoute || activeRoute.pathIds.length < 2) return null;
    const pts = activeRoute.pathIds
      .map((id) => routingEngine.nodes[id])
      .filter((pt): pt is { x: number; y: number } => Boolean(pt));
    if (pts.length < 2) return null;
    const mapped = pts.map((pt) => ({
      x: 500 + (pt.x - 500) * 0.78,
      y: 300 + (pt.y - 300) * 0.78,
    }));
    const d = mapped.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    return { d, start: mapped[0], end: mapped[mapped.length - 1] };
  }, [plannedOverlay, activeRoute]);

  const bg = isDark ? '#090d16' : '#e9eef4';
  const lineSubtle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.12)';
  const lineStrong = isDark ? 'rgba(44,224,232,0.42)' : 'rgba(8,145,178,0.45)';
  const accent = isEmergency ? '#f2545b' : isDark ? '#2ce0e8' : '#0891b2';
  const textMain = isDark ? '#edf2f8' : '#0f172a';
  const textMuted = isDark ? '#91a0b8' : '#475569';

  return (
    <div className="w-full cs-surface rounded-[4px] p-3">
      {reason && (
        <div
          className="mb-2 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b"
          style={{ color: 'var(--text-muted)', borderColor: 'var(--border-subtle)' }}
        >
          <span className="uppercase tracking-wider">2D CAD Schematic · Fallback Active</span>
          <span>{reason}</span>
        </div>
      )}

      <svg
        viewBox="0 0 1000 600"
        className="w-full h-auto rounded-[3px] border"
        style={{ background: bg, borderColor: 'var(--border-subtle)' }}
        role="img"
        aria-label="Interactive CAD vector stadium schematic digital twin — click any sector wedge to set origin seat"
      >
        <defs>
          <pattern id="cad-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke={lineSubtle} strokeWidth="0.8" />
          </pattern>
          <pattern id="cad-pitch-stripes" width="48" height="20" patternUnits="userSpaceOnUse">
            <rect width="24" height="20" fill="#135734" />
            <rect x="24" width="24" height="20" fill="#0f492b" />
          </pattern>
          <pattern id="blocked-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#f2545b" strokeWidth="2.2" strokeOpacity="0.6" />
          </pattern>
        </defs>

        <rect x="0" y="0" width="1000" height="600" fill="url(#cad-grid)" />

        {/* Corner Calibration Brackets */}
        <g stroke={accent} strokeWidth="1.5" fill="none" opacity="0.65">
          <path d="M 16 34 L 16 16 L 34 16" />
          <path d="M 966 16 L 984 16 L 984 34" />
          <path d="M 16 566 L 16 584 L 34 584" />
          <path d="M 966 584 L 984 584 L 984 566" />
        </g>

        <text x="42" y="28" fill={textMuted} fontSize="10" fontFamily="JetBrains Mono, monospace" letterSpacing="1.2">
          SEC-PLAN // 1:480 // CLICK SECTOR TO SET SEAT // {isEmergency ? 'EVAC PROTOCOL' : 'SIMULATED'}
        </text>
        <text x="958" y="28" textAnchor="end" fill={accent} fontSize="10" fontFamily="JetBrains Mono, monospace">
          N ↑ · E →
        </text>

        {/* Outer Architectural Perimeter Ellipse */}
        <ellipse
          cx="500"
          cy="300"
          rx="360"
          ry="215"
          fill={isDark ? '#0e1523' : '#d8e2ee'}
          stroke={isEmergency ? '#f2545b' : lineStrong}
          strokeWidth="1.6"
        />

        {/* 48 Radial Facade Rib Ticks */}
        <g stroke={isDark ? 'rgba(148,163,184,0.34)' : 'rgba(15,23,42,0.28)'} strokeWidth="1.2">
          {ribTicks.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
          ))}
        </g>

        {/* Concentric Stepped Tier Rings */}
        <ellipse cx="500" cy="300" rx="314" ry="184" fill={isDark ? '#121b2d' : '#e2eaf3'} stroke={isDark ? 'rgba(148,163,184,0.22)' : 'rgba(15,23,42,0.2)'} strokeWidth="1" strokeDasharray="6 4" />
        <ellipse cx="500" cy="300" rx="268" ry="154" fill="none" stroke={isDark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.16)'} strokeWidth="1" strokeDasharray="3 4" />

        {/* Clickable Zone Heat-Arc Wedges (selects seat sector!) */}
        {SECTOR_WEDGES.map(({ id, a0, a1 }) => {
          const z = zoneMap.get(id);
          if (!z) return null;
          const isBlocked = isEmergency && blockedSet.has(id);
          const isSelected = selectedSeat?.sectionId === id || selectedZoneId === id;
          const color = getDensityColor(z.density, isBlocked);
          const pathD = arcWedgePath(500, 300, 224, 128, 344, 204, a0, a1);
          return (
            <g
              key={id}
              onClick={() => {
                selectZone(id);
                selectSeat(buildSeatFromSector(venueId, id, selectedSeat?.tier || 'Lower', selectedSeat?.row || 'G', selectedSeat?.seat || 14));
              }}
              style={{ cursor: 'pointer' }}
            >
              <path
                d={pathD}
                fill={color}
                fillOpacity={isBlocked ? 0.24 : isSelected ? 0.38 : 0.14 + z.density * 0.18}
                stroke={isSelected ? '#2ce0e8' : color}
                strokeWidth={isSelected ? 2.4 : 1}
                strokeOpacity={isSelected ? 1 : 0.55}
              />
              {isBlocked && <path d={pathD} fill="url(#blocked-hatch)" pointerEvents="none" />}
            </g>
          );
        })}

        {/* Striped Regulation Pitch */}
        <ellipse cx="500" cy="300" rx="222" ry="126" fill={isDark ? '#0c1220' : '#cfdbe8'} stroke={isDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.2)'} strokeWidth="1.2" />
        <rect x="332" y="196" width="336" height="208" rx="3" fill="url(#cad-pitch-stripes)" stroke="rgba(244,248,252,0.88)" strokeWidth="1.6" />
        <g stroke="rgba(244,248,252,0.86)" strokeWidth="1.3" fill="none">
          <line x1="500" y1="196" x2="500" y2="404" />
          <circle cx="500" cy="300" r="32" />
          <circle cx="500" cy="300" r="2.2" fill="#f8fafc" />
          <rect x="332" y="242" width="48" height="116" />
          <rect x="620" y="242" width="48" height="116" />
          <rect x="332" y="272" width="18" height="56" />
          <rect x="650" y="272" width="18" height="56" />
          <path d="M 380 278 A 28 28 0 0 1 380 322" />
          <path d="M 620 278 A 28 28 0 0 0 620 322" />
        </g>

        {/* Crosshair Center Axis */}
        <g stroke={isDark ? 'rgba(44,224,232,0.14)' : 'rgba(8,145,178,0.16)'} strokeWidth="0.9" strokeDasharray="4 6">
          <line x1="120" y1="300" x2="880" y2="300" />
          <line x1="500" y1="78" x2="500" y2="522" />
        </g>

        {/* Planned Multi-Option Route Spline with Hoverable Segments */}
        {plannedOverlay && (
          <g>
            <path d={plannedOverlay.d} fill="none" stroke={plannedOverlay.color} strokeWidth="8" strokeOpacity="0.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={plannedOverlay.d} fill="none" stroke={plannedOverlay.color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="10 6">
              <animate attributeName="stroke-dashoffset" from="32" to="0" dur="1.3s" repeatCount="indefinite" />
            </path>

            {/* Invisible wider hit-lines for segment hover tooltips */}
            {plannedOverlay.segments.map((item, idx) => (
              <line
                key={`seg-${idx}`}
                x1={item.x1}
                y1={item.y1}
                x2={item.x2}
                y2={item.y2}
                stroke="transparent"
                strokeWidth="16"
                style={{ cursor: 'crosshair' }}
                onMouseEnter={() => setHoveredSeg({ seg: item.seg, mx: item.mx, my: item.my })}
                onMouseLeave={() => setHoveredSeg(null)}
              />
            ))}

            {/* Seat Origin Marker */}
            <circle cx={plannedOverlay.start.x} cy={plannedOverlay.start.y} r="7" fill="#2ce0e8" stroke="#090d16" strokeWidth="2" />
            <circle cx={plannedOverlay.start.x} cy={plannedOverlay.start.y} r="12" fill="none" stroke="#2ce0e8" strokeWidth="1.2" opacity="0.7" />

            {/* Optional 1-Stop Waypoint Marker */}
            {plannedOverlay.wpNode && (
              <g>
                <rect x={plannedOverlay.wpNode.x - 6} y={plannedOverlay.wpNode.y - 6} width="12" height="12" transform={`rotate(45 ${plannedOverlay.wpNode.x} ${plannedOverlay.wpNode.y})`} fill="#f5a623" stroke="#090d16" strokeWidth="1.6" />
              </g>
            )}

            {/* Destination Target */}
            <circle cx={plannedOverlay.end.x} cy={plannedOverlay.end.y} r="7.5" fill={plannedOverlay.color} stroke="#090d16" strokeWidth="2" />
          </g>
        )}

        {/* Legacy Route Overlay (only if no seat route active) */}
        {legacyRoutePoints && (
          <g>
            <path d={legacyRoutePoints.d} fill="none" stroke="#2ce0e8" strokeWidth="3" strokeDasharray="10 6">
              <animate attributeName="stroke-dashoffset" from="32" to="0" dur="1.4s" repeatCount="indefinite" />
            </path>
            <circle cx={legacyRoutePoints.start.x} cy={legacyRoutePoints.start.y} r="5.5" fill="#f5a623" stroke="#090d16" strokeWidth="1.5" />
            <circle cx={legacyRoutePoints.end.x} cy={legacyRoutePoints.end.y} r="6" fill="#2ce0e8" stroke="#090d16" strokeWidth="1.5" />
          </g>
        )}

        {/* Leader-Line Callout Brackets */}
        {zones.map((z) => {
          const placement = CALLOUT_POSITIONS[z.id];
          if (!placement) return null;
          const isBlocked = isEmergency && blockedSet.has(z.id);
          const color = getDensityColor(z.density, isBlocked);
          const isSelected = selectedSeat?.sectionId === z.id;
          const pct = Math.round(z.density * 100);
          const labelW = 136;
          const boxX = placement.align === 'middle' ? placement.lx - labelW / 2 : placement.align === 'end' ? placement.lx - labelW : placement.lx;
          const boxY = placement.ly - 16;

          return (
            <g
              key={`callout-${z.id}`}
              onClick={() => {
                selectZone(z.id);
                selectSeat(buildSeatFromSector(venueId, z.id, selectedSeat?.tier || 'Lower', selectedSeat?.row || 'G', selectedSeat?.seat || 14));
              }}
              style={{ cursor: 'pointer' }}
            >
              <line x1={placement.ax} y1={placement.ay} x2={placement.align === 'middle' ? placement.lx : placement.align === 'end' ? boxX + labelW : boxX} y2={placement.ly} stroke={color} strokeWidth="1.2" strokeOpacity="0.8" />
              <circle cx={placement.ax} cy={placement.ay} r="3.6" fill={color} />
              <rect x={boxX} y={boxY} width={labelW} height="32" rx="3" fill={isDark ? 'rgba(9,13,22,0.92)' : 'rgba(255,255,255,0.94)'} stroke={isSelected ? '#2ce0e8' : color} strokeWidth={isSelected ? 1.8 : 1.1} />
              <rect x={boxX} y={boxY} width="3.5" height="32" rx="1" fill={color} />
              <text x={boxX + 10} y={boxY + 12} fill={textMain} fontSize="10" fontWeight="700" fontFamily="Plus Jakarta Sans, system-ui, sans-serif">
                {z.name.toUpperCase()}
              </text>
              <text x={boxX + 10} y={boxY + 25} fill={color} fontSize="9.2" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                {isBlocked ? 'BLOCKED' : `${pct}% · ${getDensityLabel(z.density)}`}
              </text>
            </g>
          );
        })}

        {/* Hover Segment Tooltip */}
        {hoveredSeg && (
          <g pointerEvents="none" transform={`translate(${Math.min(760, Math.max(20, hoveredSeg.mx - 108))}, ${Math.max(44, hoveredSeg.my - 48)})`}>
            <rect width="216" height="40" rx="3" fill="rgba(9,13,22,0.96)" stroke="#2ce0e8" strokeWidth="1.2" />
            <text x="10" y="16" fill="#edf2f8" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              {hoveredSeg.seg.label}
            </text>
            <text x="10" y="31" fill="#91a0b8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {hoveredSeg.seg.distMeters}m · {hoveredSeg.seg.walkSec}s · {hoveredSeg.seg.densityPct}% · {hoveredSeg.seg.stepFree ? 'STEP-FREE' : 'STAIRS'}
            </text>
          </g>
        )}

        {/* Legend Footer */}
        <g transform="translate(26, 568)" fontFamily="JetBrains Mono, monospace" fontSize="9.2" fill={textMuted}>
          <rect x="0" y="-7" width="8" height="8" fill="#18c98f" rx="1" />
          <text x="12" y="1">CLEAR</text>
          <rect x="58" y="-7" width="8" height="8" fill="#f5a623" rx="1" />
          <text x="70" y="1">MOD / ACCESSIBLE</text>
          <rect x="178" y="-7" width="8" height="8" fill="#f2545b" rx="1" />
          <text x="190" y="1">HIGH / BLK</text>
        </g>
      </svg>
    </div>
  );
}
