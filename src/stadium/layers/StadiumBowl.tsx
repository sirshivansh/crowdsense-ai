import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { STADIUM_DIM, getDensityColor } from '../constants';
import { createPitchTexture, createRibbonTexture, createTierRiserTexture } from '../textures';
import { useCrowdStore } from '../../store/useCrowdStore';
import { useScrollStore } from '../../store/useScrollStore';
import {
  STADIUM_GRAPH_NODES,
  buildSeatFromSector,
  type SeatTier,
} from '../../algorithms/seatPlanner';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface SeatSpec {
  x: number;
  y: number;
  z: number;
  rotY: number;
  zoneId: string;
}

interface SectorArcSpec {
  zoneId: string;
  startDeg: number;
  endDeg: number;
}

const SECTOR_ARCS: SectorArcSpec[] = [
  { zoneId: 'section_101', startDeg: -135, endDeg: -45 },
  { zoneId: 'section_205', startDeg: 45, endDeg: 135 },
  { zoneId: 'restroom_north', startDeg: -178, endDeg: -137 },
  { zoneId: 'food_court', startDeg: 2, endDeg: 43 },
  { zoneId: 'gate_b', startDeg: -43, endDeg: -2 },
  { zoneId: 'gate_a', startDeg: 137, endDeg: 178 },
];

/**
 * Generates an elliptical tiered stand geometry ring with stepped UV coordinates.
 */
function buildTierGeometry(
  innerRx: number,
  innerRz: number,
  outerRx: number,
  outerRz: number,
  yBottom: number,
  yTop: number,
  segments = 72
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = u * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);

    positions.push(cos * innerRx, yBottom, sin * innerRz);
    positions.push(cos * outerRx, yTop, sin * outerRz);
    positions.push(cos * outerRx, yBottom, sin * outerRz);

    uvs.push(u * 4, 0, u * 4, 1, u * 4, 0);
  }

  for (let i = 0; i < segments; i++) {
    const b = i * 3;
    indices.push(b, b + 3, b + 1);
    indices.push(b + 1, b + 3, b + 4);
    indices.push(b + 1, b + 4, b + 2);
    indices.push(b + 2, b + 4, b + 5);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a translucent sector heat-arc band floating flush above the seating tier slope.
 */
function buildSectorArcGeometry(
  innerRx: number,
  innerRz: number,
  outerRx: number,
  outerRz: number,
  yBottom: number,
  yTop: number,
  startDeg: number,
  endDeg: number,
  segments = 24
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const start = (startDeg * Math.PI) / 180;
  const end = (endDeg * Math.PI) / 180;

  for (let i = 0; i <= segments; i++) {
    const a = THREE.MathUtils.lerp(start, end, i / segments);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    positions.push(cos * innerRx, yBottom, sin * innerRz);
    positions.push(cos * outerRx, yTop, sin * outerRz);
  }

  for (let i = 0; i < segments; i++) {
    const b = i * 2;
    indices.push(b, b + 2, b + 1);
    indices.push(b + 1, b + 2, b + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function mapAngleToZone(angle: number): string {
  const deg = (angle * 180) / Math.PI;
  if (deg >= -135 && deg <= -45) return 'section_101';
  if (deg >= 45 && deg <= 135) return 'section_205';
  if (deg > -180 && deg < -135) return 'restroom_north';
  if (deg > 0 && deg < 45) return 'food_court';
  if (deg >= -45 && deg <= 0) return 'gate_b';
  return 'gate_a';
}

export function StadiumBowl() {
  const visible = useScrollStore((s) => s.layers.bowl);
  const theme = useScrollStore((s) => s.theme);
  const reducedMotion = useScrollStore((s) => s.reducedMotion);
  const zones = useCrowdStore((s) => s.zones);
  const blockedZones = useCrowdStore((s) => s.blockedZones);
  const venueId = useCrowdStore((s) => s.venueId);
  const selectedSeat = useCrowdStore((s) => s.selectedSeat);
  const selectSeat = useCrowdStore((s) => s.selectSeat);
  const isDark = theme === 'dark';

  const crowdRef = useRef<THREE.InstancedMesh>(null);
  const beaconRingRef = useRef<THREE.Mesh>(null);
  const pitchTex = useMemo(() => createPitchTexture(), []);
  const ribbonTex = useMemo(() => createRibbonTexture(), []);
  const tierRiserTex = useMemo(() => createTierRiserTexture(isDark), [isDark]);

  useEffect(() => () => pitchTex.dispose(), [pitchTex]);
  useEffect(() => () => ribbonTex.dispose(), [ribbonTex]);
  useEffect(() => () => tierRiserTex.dispose(), [tierRiserTex]);

  const lowerTierGeo = useMemo(() => buildTierGeometry(29.5, 21.0, 38.0, 29.0, 0.5, 5.8, 72), []);
  const midTierGeo = useMemo(() => buildTierGeometry(37.5, 28.5, 44.5, 34.8, 6.2, 11.4, 72), []);
  const upperTierGeo = useMemo(() => buildTierGeometry(44.0, 34.2, 51.2, 40.5, 11.9, 17.8, 72), []);

  const sectorGeos = useMemo(
    () =>
      SECTOR_ARCS.map((arc) => ({
        zoneId: arc.zoneId,
        geo: buildSectorArcGeometry(30.2, 21.6, 50.6, 39.9, 0.95, 17.65, arc.startDeg, arc.endDeg, 20),
      })),
    []
  );

  useEffect(() => {
    return () => {
      lowerTierGeo.dispose();
      midTierGeo.dispose();
      upperTierGeo.dispose();
      sectorGeos.forEach((s) => s.geo.dispose());
    };
  }, [lowerTierGeo, midTierGeo, upperTierGeo, sectorGeos]);

  // Grounded low-profile spectator clusters across 3 tiers (zero foreground giant pills)
  const seats = useMemo<SeatSpec[]>(() => {
    const out: SeatSpec[] = [];
    const tiers = [
      { rows: 5, inRx: 30.8, inRz: 22.0, outRx: 37.2, outRz: 28.2, y0: 1.4, y1: 5.5, cols: 64 },
      { rows: 5, inRx: 38.4, inRz: 29.4, outRx: 43.9, outRz: 34.1, y0: 7.0, y1: 11.2, cols: 72 },
      { rows: 5, inRx: 45.0, inRz: 35.1, outRx: 50.3, outRz: 39.6, y0: 12.7, y1: 17.2, cols: 80 },
    ];
    for (const tier of tiers) {
      for (let r = 0; r < tier.rows; r++) {
        const f = tier.rows === 1 ? 0.5 : r / (tier.rows - 1);
        const rx = THREE.MathUtils.lerp(tier.inRx, tier.outRx, f);
        const rz = THREE.MathUtils.lerp(tier.inRz, tier.outRz, f);
        const y = THREE.MathUtils.lerp(tier.y0, tier.y1, f);
        for (let c = 0; c < tier.cols; c++) {
          if (c % 8 === 0) continue; // Radial concrete stair aisles
          const a = (c / tier.cols) * Math.PI * 2 - Math.PI;
          out.push({
            x: Math.cos(a) * rx,
            y,
            z: Math.sin(a) * rz,
            rotY: -a - Math.PI / 2,
            zoneId: mapAngleToZone(a),
          });
        }
      }
    }
    return out;
  }, []);

  useEffect(() => {
    const mesh = crowdRef.current;
    if (!mesh) return;
    const densityMap = new Map(zones.map((z) => [z.id, z.density]));
    const blockedSet = new Set(blockedZones);

    for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      const d = densityMap.get(s.zoneId) ?? 0.45;
      const isBlocked = blockedSet.has(s.zoneId);
      // Deterministic occupancy culling: sparse seats vanish neatly at lower density
      const hash = ((i * 2654435761) >>> 0) / 4294967295;
      if (!isBlocked && hash > Math.min(0.98, 0.25 + d * 0.78)) {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
      } else {
        const hScale = 0.75 + d * 0.3;
        _dummy.position.set(s.x, s.y + 0.24 * hScale, s.z);
        _dummy.rotation.set(0, s.rotY, 0);
        _dummy.scale.set(0.95, hScale, 0.95);
      }
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);

      _color.set(getDensityColor(d, isBlocked));
      const lum = 0.78 + ((i * 17) % 10) * 0.032;
      _color.multiplyScalar(lum);
      mesh.setColorAt(i, _color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [seats, zones, blockedZones]);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.getElapsedTime();
    ribbonTex.offset.x = (t * 0.02) % 1;
    if (beaconRingRef.current) {
      const s = 1 + Math.sin(t * 3.4) * 0.22;
      beaconRingRef.current.scale.set(s, s, 1);
    }
  });

  if (!visible) return null;

  const densityMap = new Map(zones.map((z) => [z.id, z.density]));
  const blockedSet = new Set(blockedZones);

  return (
    <group name="L1-stadium-bowl">
      {/* Manicured Football Pitch (y=0.52 — fully visible above outer plinth y=0.18!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.52, 0]} receiveShadow>
        <planeGeometry args={[STADIUM_DIM.pitchLength, STADIUM_DIM.pitchWidth]} />
        <meshStandardMaterial map={pitchTex} roughness={0.9} metalness={0.02} />
      </mesh>

      {/* Pitch Outer Track / Apron */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.48, 0]} receiveShadow>
        <planeGeometry args={[64, 46]} />
        <meshStandardMaterial color={isDark ? '#101826' : '#96a7ba'} roughness={0.85} metalness={0.08} />
      </mesh>

      {/* Left & Right Goal Posts + Nets */}
      {[-1, 1].map((dir) => (
        <group key={dir} position={[dir * (STADIUM_DIM.pitchLength * 0.5 - 2.6), 0.52, 0]}>
          <mesh position={[0, 2.2, 0]}>
            <boxGeometry args={[0.16, 0.16, 6.2]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} metalness={0.5} />
          </mesh>
          <mesh position={[0, 1.1, -3.05]}>
            <boxGeometry args={[0.16, 2.2, 0.16]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} metalness={0.5} />
          </mesh>
          <mesh position={[0, 1.1, 3.05]}>
            <boxGeometry args={[0.16, 2.2, 0.16]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} metalness={0.5} />
          </mesh>
          <mesh position={[dir * 0.9, 1.1, 0]}>
            <boxGeometry args={[1.8, 2.15, 6.0]} />
            <meshStandardMaterial color="#e2e8f0" transparent opacity={0.22} wireframe />
          </mesh>
        </group>
      ))}

      {/* Perimeter LED Ribbon Boards */}
      {[
        { pos: [0, 1.0, -18.3] as [number, number, number], rot: [0, 0, 0] as [number, number, number], w: 50 },
        { pos: [0, 1.0, 18.3] as [number, number, number], rot: [0, Math.PI, 0] as [number, number, number], w: 50 },
        { pos: [-27.2, 1.0, 0] as [number, number, number], rot: [0, Math.PI / 2, 0] as [number, number, number], w: 32 },
        { pos: [27.2, 1.0, 0] as [number, number, number], rot: [0, -Math.PI / 2, 0] as [number, number, number], w: 32 },
      ].map((b, i) => (
        <mesh key={i} position={b.pos} rotation={b.rot}>
          <planeGeometry args={[b.w, 0.95]} />
          <meshStandardMaterial
            map={ribbonTex}
            emissive="#2ce0e8"
            emissiveMap={ribbonTex}
            emissiveIntensity={isDark ? 0.72 : 0.35}
            roughness={0.42}
          />
        </mesh>
      ))}

      {/* Three Stacked Seating Bowl Tiers with Crisp Stepped Riser Texture */}
      <mesh geometry={lowerTierGeo} receiveShadow castShadow>
        <meshStandardMaterial map={tierRiserTex} roughness={0.82} metalness={0.14} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={midTierGeo} receiveShadow castShadow>
        <meshStandardMaterial map={tierRiserTex} roughness={0.8} metalness={0.16} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={upperTierGeo} receiveShadow castShadow>
        <meshStandardMaterial map={tierRiserTex} roughness={0.8} metalness={0.18} side={THREE.DoubleSide} />
      </mesh>

      {/* Clickable Raycasted Sector Heat-Arcs (no 60k individual seat meshes!) */}
      {sectorGeos.map(({ zoneId, geo }) => {
        const d = densityMap.get(zoneId) ?? 0.45;
        const isBlocked = blockedSet.has(zoneId);
        const col = getDensityColor(d, isBlocked);
        const isPicked = selectedSeat?.sectionId === zoneId;
        return (
          <mesh
            key={zoneId}
            geometry={geo}
            onClick={(e) => {
              e.stopPropagation();
              const y = e.point.y;
              const tier: SeatTier = y >= 12 ? 'Upper' : y >= 6.4 ? 'Mid' : 'Lower';
              const row = tier === 'Upper' ? 'K' : tier === 'Mid' ? 'D' : 'G';
              const seatNum = ((Math.abs(Math.round(e.point.x + e.point.z)) % 24) + 1);
              selectSeat(buildSeatFromSector(venueId, zoneId, tier, row, seatNum));
            }}
          >
            <meshBasicMaterial
              color={col}
              transparent
              opacity={isBlocked ? 0.3 : isPicked ? 0.26 : 0.08 + d * 0.14}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        );
      })}

      {/* 3D Seat Beacon Marker at selected vomitory */}
      {selectedSeat && STADIUM_GRAPH_NODES[selectedSeat.entryNodeId] && (() => {
        const [sx, sy, sz] = STADIUM_GRAPH_NODES[selectedSeat.entryNodeId].pos3d;
        const tierOffsetY = selectedSeat.tier === 'Upper' ? 7.5 : selectedSeat.tier === 'Mid' ? 3.5 : 0.2;
        return (
          <group position={[sx, sy + tierOffsetY, sz]}>
            {/* Vertical Beacon Shaft */}
            <mesh position={[0, 4.2, 0]}>
              <cylinderGeometry args={[0.14, 0.14, 8.4, 8]} />
              <meshStandardMaterial
                color="#2ce0e8"
                emissive="#2ce0e8"
                emissiveIntensity={1.6}
                transparent
                opacity={0.78}
                toneMapped={false}
              />
            </mesh>
            {/* Floating Diamond Reticle Pin */}
            <mesh position={[0, 8.6, 0]} rotation={[0, Math.PI / 4, 0]}>
              <octahedronGeometry args={[1.3, 0]} />
              <meshStandardMaterial
                color="#f5a623"
                emissive="#f5a623"
                emissiveIntensity={1.8}
                toneMapped={false}
              />
            </mesh>
            {/* Pulsing Ground Ring */}
            <mesh ref={beaconRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.4, 0]}>
              <ringGeometry args={[2.0, 2.9, 28]} />
              <meshBasicMaterial color="#2ce0e8" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          </group>
        );
      })()}

      {/* Compact Seated Crowd Density Clusters (never photobomb foreground!) */}
      <instancedMesh ref={crowdRef} args={[undefined, undefined, seats.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.24, 0.32, 0.56, 6]} />
        <meshStandardMaterial roughness={0.6} metalness={0.12} />
      </instancedMesh>
    </group>
  );
}
