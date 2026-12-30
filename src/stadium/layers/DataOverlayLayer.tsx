import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { NODE_POS_3D, getDensityColor, sampleCameraKeyframe } from '../constants';
import { STADIUM_GRAPH_NODES, waypointIdToNodeId } from '../../algorithms/seatPlanner';
import { useCrowdStore } from '../../store/useCrowdStore';
import { useScrollStore } from '../../store/useScrollStore';

function buildCurveFromPositions(positions: [number, number, number][]): THREE.CatmullRomCurve3 | null {
  const pts = positions.map((p) => new THREE.Vector3(p[0], p[1] + 2.2, p[2]));
  if (pts.length < 2) return null;
  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
}

export function DataOverlayLayer() {
  const visible = useScrollStore((s) => s.layers.overlay);
  const activeScene = useScrollStore((s) => s.activeScene);
  const reducedMotion = useScrollStore((s) => s.reducedMotion);
  const zones = useCrowdStore((s) => s.zones);
  const blockedZones = useCrowdStore((s) => s.blockedZones);
  const mode = useCrowdStore((s) => s.mode);
  const activeRoute = useCrowdStore((s) => s.activeRoute);
  const plannedRoutes = useCrowdStore((s) => s.plannedRoutes);
  const routeProfile = useCrowdStore((s) => s.routeProfile);
  const selectedZoneId = useCrowdStore((s) => s.selectedZoneId);
  const selectZone = useCrowdStore((s) => s.selectZone);
  const isEmergency = mode === 'emergency';

  const [hoveredSegIdx, setHoveredSegIdx] = useState<number | null>(null);
  const beaconMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pulseBeadRef = useRef<THREE.Mesh>(null);
  const pulseBead2Ref = useRef<THREE.Mesh>(null);

  const activePlanned = plannedRoutes[routeProfile];

  // Prefer multi-option planned seat route; fall back to legacy activeRoute
  const routeData = useMemo(() => {
    if (activePlanned && activePlanned.pathIds.length >= 2) {
      const positions = activePlanned.pathIds
        .map((id) => STADIUM_GRAPH_NODES[id]?.pos3d)
        .filter((p): p is [number, number, number] => Boolean(p));
      if (positions.length >= 2) {
        return {
          positions,
          segments: activePlanned.segments,
          waypointNodeId: activePlanned.waypointId ? waypointIdToNodeId(activePlanned.waypointId) : null,
          entersBlocked: activePlanned.entersBlocked,
          isAccessible: activePlanned.profile === 'accessible',
          isLeastCrowded: activePlanned.profile === 'least_crowded',
        };
      }
    }

    if (activeRoute && activeRoute.pathIds.length >= 2) {
      const positions = activeRoute.pathIds
        .map((id) => NODE_POS_3D[id])
        .filter((p): p is [number, number, number] => Boolean(p));
      if (positions.length >= 2) {
        return {
          positions,
          segments: [],
          waypointNodeId: null,
          entersBlocked: activeRoute.entersBlocked,
          isAccessible: false,
          isLeastCrowded: false,
        };
      }
    }

    return null;
  }, [activePlanned, activeRoute]);

  const routeCurve = useMemo(() => {
    if (!routeData) return null;
    return buildCurveFromPositions(routeData.positions);
  }, [routeData]);

  const routeTubeGeo = useMemo(() => {
    if (!routeCurve) return null;
    return new THREE.TubeGeometry(routeCurve, 72, 0.56, 8, false);
  }, [routeCurve]);

  useEffect(() => () => {
    routeTubeGeo?.dispose();
  }, [routeTubeGeo]);

  // Individual clickable/hoverable segment geometries for tooltips
  const segmentMeshes = useMemo(() => {
    if (!routeData || routeData.segments.length === 0) return [];
    return routeData.segments.map((seg) => {
      const a = STADIUM_GRAPH_NODES[seg.from]?.pos3d;
      const b = STADIUM_GRAPH_NODES[seg.to]?.pos3d;
      if (!a || !b) return null;
      const mid: [number, number, number] = [
        (a[0] + b[0]) * 0.5,
        (a[1] + b[1]) * 0.5 + 2.4,
        (a[2] + b[2]) * 0.5,
      ];
      return { seg, mid };
    });
  }, [routeData]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const { scrollProgress } = useScrollStore.getState();
    const kf = sampleCameraKeyframe(scrollProgress);
    const intensity = isEmergency ? 1.0 : kf.heatmapIntensity;
    if (beaconMatRef.current) {
      const pulse = 0.78 + Math.sin(t * 3.2) * 0.22;
      beaconMatRef.current.emissiveIntensity = intensity * 1.25 * pulse;
    }

    if (routeCurve && !reducedMotion) {
      if (pulseBeadRef.current) {
        const u = (t * 0.19) % 1;
        routeCurve.getPointAt(u, pulseBeadRef.current.position);
      }
      if (pulseBead2Ref.current) {
        const u2 = (t * 0.19 + 0.5) % 1;
        routeCurve.getPointAt(u2, pulseBead2Ref.current.position);
      }
    }
  });

  if (!visible) return null;

  const showTacticalLabels = isEmergency || activeScene === 5 || activeScene === 2 || selectedZoneId !== null;
  const blockedSet = new Set(blockedZones);

  const routeColor = routeData?.entersBlocked
    ? '#f2545b'
    : isEmergency
      ? '#18c98f'
      : routeData?.isAccessible
        ? '#f5a623'
        : routeData?.isLeastCrowded
          ? '#18c98f'
          : '#2ce0e8';

  const wpPos = routeData?.waypointNodeId ? STADIUM_GRAPH_NODES[routeData.waypointNodeId]?.pos3d : null;

  return (
    <group name="L4-data-overlay">
      {zones.map((zone) => {
        const pos = NODE_POS_3D[zone.id];
        if (!pos) return null;
        const isBlocked = isEmergency && blockedSet.has(zone.id);
        const color = getDensityColor(zone.density, isBlocked);
        const isSelected = selectedZoneId === zone.id;
        const radius = 5.0 + zone.density * 3.6 + (isSelected ? 1.2 : 0);
        const showLabel =
          isSelected ||
          (showTacticalLabels && (isBlocked || zone.density >= 0.72 || zone.id === 'gate_a' || zone.id === 'gate_b'));

        return (
          <group
            key={zone.id}
            position={[pos[0], pos[1] + 0.3, pos[2]]}
            onClick={(e) => {
              e.stopPropagation();
              selectZone(isSelected ? null : zone.id);
            }}
          >
            {/* Precision Heatmap Ring */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.35, 0]}>
              <ringGeometry args={[radius - 0.85, radius, 40]} />
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={isBlocked || zone.density >= 0.75 ? 1.25 : 0.75}
                transparent
                opacity={isSelected ? 0.9 : 0.58}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>

            {/* Inner Soft Heat Disc */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.3, 0]}>
              <circleGeometry args={[radius - 0.85, 32]} />
              <meshBasicMaterial color={color} transparent opacity={0.1} side={THREE.DoubleSide} />
            </mesh>

            {/* Slim Vertical Telemetry Beacon */}
            {(zone.density >= 0.75 || isBlocked || isSelected) && (
              <mesh position={[0, 4.6, 0]}>
                <cylinderGeometry args={[0.16, 0.16, 6.8, 8]} />
                <meshStandardMaterial
                  ref={zone.id === 'food_court' ? beaconMatRef : undefined}
                  color={color}
                  emissive={color}
                  emissiveIntensity={1.1}
                  transparent
                  opacity={0.72}
                  toneMapped={false}
                />
              </mesh>
            )}

            {/* Compact Monospaced Tactical Tag */}
            {showLabel && (
              <Html position={[0, 10.2, 0]} center distanceFactor={105} zIndexRange={[10, 0]}>
                <button
                  type="button"
                  onClick={() => selectZone(isSelected ? null : zone.id)}
                  className="pointer-events-auto whitespace-nowrap px-2 py-0.5 rounded-[3px] text-[10px] font-semibold font-mono tracking-wider uppercase border transition-transform hover:scale-105"
                  style={{
                    backgroundColor: isBlocked ? 'rgba(68, 15, 22, 0.94)' : 'rgba(9, 13, 22, 0.90)',
                    borderColor: color,
                    color: '#edf2f8',
                  }}
                >
                  {isEmergency && (zone.id === 'gate_a' || zone.id === 'gate_b')
                    ? `EXIT · ${zone.name}`
                    : isBlocked
                      ? `BLK · ${zone.name}`
                      : `${zone.name} · ${Math.round(zone.density * 100)}%`}
                </button>
              </Html>
            )}
          </group>
        );
      })}

      {/* 3D Animated Multi-Option / Evacuation Spline */}
      {routeTubeGeo && (
        <group>
          <mesh geometry={routeTubeGeo}>
            <meshStandardMaterial
              color={routeColor}
              emissive={routeColor}
              emissiveIntensity={1.35}
              roughness={0.22}
              metalness={0.3}
              transparent
              opacity={0.86}
              toneMapped={false}
            />
          </mesh>

          {/* Animated Directional Signal Beads */}
          <mesh ref={pulseBeadRef}>
            <sphereGeometry args={[1.0, 12, 12]} />
            <meshBasicMaterial color="#edf2f8" toneMapped={false} />
          </mesh>
          <mesh ref={pulseBead2Ref}>
            <sphereGeometry args={[0.85, 12, 12]} />
            <meshBasicMaterial color="#f5a623" toneMapped={false} />
          </mesh>

          {/* 1-Stop Waypoint Marker */}
          {wpPos && (
            <group position={[wpPos[0], wpPos[1] + 2.8, wpPos[2]]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[1.9, 2.7, 24]} />
                <meshBasicMaterial color="#f5a623" side={THREE.DoubleSide} toneMapped={false} />
              </mesh>
            </group>
          )}

          {/* Hoverable Segment Nodes for Tooltips (only visible in open/tactical views) */}
          {(activeScene >= 2 && activeScene <= 5) &&
            segmentMeshes.map((item, idx) =>
              item ? (
                <group
                  key={`${item.seg.from}-${item.seg.to}-${idx}`}
                  position={item.mid}
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    setHoveredSegIdx(idx);
                  }}
                  onPointerOut={() => setHoveredSegIdx((prev) => (prev === idx ? null : prev))}
                >
                  <mesh>
                    <sphereGeometry args={[1.2, 8, 8]} />
                    <meshBasicMaterial transparent opacity={0} />
                  </mesh>
                  {hoveredSegIdx === idx && (
                    <Html position={[0, 3.2, 0]} center distanceFactor={90} zIndexRange={[20, 0]}>
                      <div
                        className="pointer-events-none whitespace-nowrap px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono border shadow-xl"
                        style={{
                          backgroundColor: 'rgba(9,13,22,0.95)',
                          borderColor: routeColor,
                          color: '#edf2f8',
                        }}
                      >
                        <div className="font-bold">{item.seg.label}</div>
                        <div style={{ color: '#91a0b8' }}>
                          {item.seg.distMeters}m · {item.seg.walkSec}s · {item.seg.densityPct}% ·{' '}
                          {item.seg.stepFree ? 'STEP-FREE' : 'STAIRS'}
                        </div>
                      </div>
                    </Html>
                  )}
                </group>
              ) : null
            )}
        </group>
      )}
    </group>
  );
}
