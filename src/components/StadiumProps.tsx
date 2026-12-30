import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

export type GateAlertStatus = 'ok' | 'alert';

export interface TurnstileBoothProps {
  name?: string;
  position?: [number, number, number];
  rotationY?: number;
  status?: GateAlertStatus;
  lanes?: number;
  opacity?: number;
}

export interface KioskTowerProps {
  name?: string;
  position?: [number, number, number];
  rotationY?: number;
  status?: GateAlertStatus;
  opacity?: number;
}

export interface CurvedSeatingBlockProps {
  name?: string;
  position?: [number, number, number];
  rotationY?: number;
  tiers?: number;
  seatsPerBank?: number;
  arcAngle?: number;
  radius?: number;
  visible?: boolean;
  opacity?: number;
}

/**
 * Turnstile gate booth with attached glass security booth, turnstile pedestals,
 * swing barriers, and status-reactive cyan/red LED strips.
 * Properly disposes all memoized materials on unmount / dependency change.
 */
export function StadiumTurnstileBooth({
  name = 'prop_turnstile_booth',
  position = [0, 0, 0],
  rotationY = 0,
  status = 'ok',
  lanes = 3,
  opacity = 1,
}: TurnstileBoothProps) {
  const mats = useMemo(() => {
    const steel = new THREE.MeshStandardMaterial({
      color: '#222730',
      metalness: 0.72,
      roughness: 0.34,
      transparent: true,
    });
    const trim = new THREE.MeshStandardMaterial({
      color: '#394250',
      metalness: 0.65,
      roughness: 0.4,
      transparent: true,
    });
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#b7dce8',
      transparent: true,
      opacity: 0.32,
      roughness: 0.14,
      metalness: 0.05,
    });
    const barrier = new THREE.MeshPhysicalMaterial({
      color: '#e2f1f7',
      transparent: true,
      opacity: 0.55,
      roughness: 0.2,
    });
    const led = new THREE.MeshStandardMaterial({
      color: status === 'ok' ? '#22d3ee' : '#f87171',
      emissive: status === 'ok' ? '#06b6d4' : '#ef4444',
      emissiveIntensity: 1.9,
      roughness: 0.2,
      transparent: true,
    });
    return { steel, trim, glass, barrier, led };
  }, [status]);

  useEffect(() => {
    mats.steel.opacity = opacity;
    mats.trim.opacity = opacity;
    mats.glass.opacity = 0.32 * opacity;
    mats.barrier.opacity = 0.55 * opacity;
    mats.led.opacity = opacity;
    const dw = opacity >= 0.99;
    mats.steel.depthWrite = dw;
    mats.trim.depthWrite = dw;
    mats.led.depthWrite = dw;
  }, [mats, opacity]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  const laneWidth = 0.92;
  const gateWidth = lanes * laneWidth + 0.4;
  const boothWidth = 2.05;
  const totalWidth = gateWidth + boothWidth;
  const height = 2.9;
  const depth = 1.75;

  return (
    <group name={name} position={position} rotation={[0, rotationY, 0]} visible={opacity > 0.02}>
      {/* Overhead portal canopy */}
      <mesh position={[0, height, 0]} material={mats.steel} castShadow receiveShadow>
        <boxGeometry args={[totalWidth, 0.18, depth]} />
      </mesh>
      {/* Front & top LED bands */}
      <mesh position={[0, height + 0.06, depth / 2 - 0.06]} material={mats.led}>
        <boxGeometry args={[totalWidth - 0.25, 0.05, 0.06]} />
      </mesh>
      <mesh position={[-boothWidth / 2, height - 0.07, depth / 2 + 0.01]} material={mats.led}>
        <boxGeometry args={[gateWidth - 0.2, 0.05, 0.03]} />
      </mesh>

      {/* Left portal pillar */}
      <mesh position={[-totalWidth / 2 + 0.1, height / 2, 0]} material={mats.steel} castShadow>
        <boxGeometry args={[0.2, height, depth * 0.9]} />
      </mesh>

      {/* Attached security / attendant booth */}
      <group position={[gateWidth / 2, 0, 0]}>
        <mesh position={[0, 0.52, 0]} material={mats.trim} castShadow receiveShadow>
          <boxGeometry args={[boothWidth, 1.04, depth * 0.96]} />
        </mesh>
        <mesh position={[0, 1.95, 0]} material={mats.glass}>
          <boxGeometry args={[boothWidth - 0.08, 1.78, depth * 0.92]} />
        </mesh>
        {[
          [-boothWidth / 2 + 0.05, -depth / 2 + 0.08],
          [boothWidth / 2 - 0.05, -depth / 2 + 0.08],
          [-boothWidth / 2 + 0.05, depth / 2 - 0.08],
          [boothWidth / 2 - 0.05, depth / 2 - 0.08],
        ].map(([x, z], i) => (
          <mesh key={i} position={[x, height / 2, z]} material={mats.steel} castShadow>
            <boxGeometry args={[0.1, height, 0.1]} />
          </mesh>
        ))}
      </group>

      {/* Turnstile pedestals + vertical LED strips + swing barriers */}
      {Array.from({ length: lanes + 1 }).map((_, idx) => {
        const x = -totalWidth / 2 + 0.2 + idx * laneWidth;
        return (
          <group key={idx} position={[x, 0, 0.05]}>
            <mesh position={[0, 0.54, 0]} material={mats.steel} castShadow receiveShadow>
              <boxGeometry args={[0.22, 1.08, 1.05]} />
            </mesh>
            <mesh position={[0, 0.56, 0.535]} material={mats.led}>
              <boxGeometry args={[0.04, 0.86, 0.025]} />
            </mesh>
            {idx < lanes && (
              <mesh position={[laneWidth / 2, 0.78, 0.12]} material={mats.barrier}>
                <boxGeometry args={[laneWidth - 0.26, 0.52, 0.05]} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

/**
 * Concourse wayfinding & ticketing kiosk tower with angled cap, cyan-bordered
 * display panel, and scanner slot. Disposes materials on unmount.
 */
export function ConcourseKioskTower({
  name = 'prop_kiosk_tower',
  position = [0, 0, 0],
  rotationY = 0,
  status = 'ok',
  opacity = 1,
}: KioskTowerProps) {
  const mats = useMemo(() => {
    const housing = new THREE.MeshStandardMaterial({
      color: '#252b34',
      metalness: 0.6,
      roughness: 0.42,
      transparent: true,
    });
    const screen = new THREE.MeshStandardMaterial({
      color: '#0f2942',
      emissive: '#0c4a6e',
      emissiveIntensity: 0.75,
      roughness: 0.2,
      transparent: true,
    });
    const led = new THREE.MeshStandardMaterial({
      color: status === 'ok' ? '#22d3ee' : '#f87171',
      emissive: status === 'ok' ? '#06b6d4' : '#ef4444',
      emissiveIntensity: 1.7,
      transparent: true,
    });
    const slot = new THREE.MeshStandardMaterial({
      color: '#0d1015',
      roughness: 0.7,
      transparent: true,
    });
    return { housing, screen, led, slot };
  }, [status]);

  useEffect(() => {
    Object.values(mats).forEach((m) => {
      m.opacity = opacity;
      m.depthWrite = opacity >= 0.99;
    });
  }, [mats, opacity]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  return (
    <group name={name} position={position} rotation={[0, rotationY, 0]} visible={opacity > 0.02}>
      <mesh position={[0, 0.08, 0]} material={mats.housing} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.66, 0.16, 20]} />
      </mesh>
      <mesh position={[0, 1.35, 0]} material={mats.housing} castShadow receiveShadow>
        <boxGeometry args={[0.92, 2.45, 0.46]} />
      </mesh>
      <mesh position={[0, 2.66, 0.03]} rotation={[0.14, 0, 0]} material={mats.housing} castShadow>
        <boxGeometry args={[0.95, 0.22, 0.52]} />
      </mesh>
      <mesh position={[0, 2.55, 0.27]} material={mats.led}>
        <boxGeometry args={[0.86, 0.04, 0.03]} />
      </mesh>
      <mesh position={[0, 1.62, 0.232]} material={mats.led}>
        <boxGeometry args={[0.74, 1.48, 0.02]} />
      </mesh>
      <mesh position={[0, 1.62, 0.246]} material={mats.screen}>
        <boxGeometry args={[0.68, 1.42, 0.02]} />
      </mesh>
      <mesh position={[0, 0.72, 0.27]} rotation={[-0.45, 0, 0]} material={mats.housing}>
        <boxGeometry args={[0.76, 0.24, 0.24]} />
      </mesh>
      <mesh position={[0, 0.69, 0.36]} material={mats.slot}>
        <boxGeometry args={[0.24, 0.06, 0.05]} />
      </mesh>
    </group>
  );
}

/**
 * Curved stadium seating block using TRUE annular arc ExtrudeGeometry risers
 * (instead of overlapping solid pie wedges) aligned on the exact same +Z
 * coordinate frame as the central stairs and instanced dark seats.
 */
export function CurvedSeatingBlock({
  name = 'prop_curved_seating',
  position = [0, 0, 0],
  rotationY = 0,
  tiers = 4,
  seatsPerBank = 7,
  arcAngle = 0.52,
  radius = 12,
  visible = true,
  opacity = 1,
}: CurvedSeatingBlockProps) {
  const seatMeshRef = useRef<THREE.InstancedMesh>(null);
  const riserDepth = 0.85;
  const riserHeight = 0.42;
  const aisleHalfWidth = 0.045;

  const materials = useMemo(() => {
    const concrete = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.85,
      metalness: 0.12,
      transparent: true,
    });
    const seat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.62,
      metalness: 0.22,
      transparent: true,
    });
    return { concrete, seat };
  }, []);

  useEffect(() => {
    materials.concrete.opacity = opacity;
    materials.seat.opacity = opacity;
    const dw = opacity >= 0.99;
    materials.concrete.depthWrite = dw;
    materials.seat.depthWrite = dw;
  }, [materials, opacity]);

  useEffect(() => {
    return () => {
      materials.concrete.dispose();
      materials.seat.dispose();
    };
  }, [materials]);

  // Annular arc geometries centered on +Z to match seat trigonometry (sin(a)*r, cos(a)*r)
  const riserGeometries = useMemo(() => {
    const segs = 28;
    return Array.from({ length: tiers }).map((_, t) => {
      const rInner = radius + t * riserDepth;
      const rOuter = rInner + riserDepth;
      const depth = riserHeight;

      const shape = new THREE.Shape();
      for (let i = 0; i <= segs; i++) {
        const a = -arcAngle / 2 + (arcAngle * i) / segs;
        const x = Math.sin(a) * rOuter;
        const y = Math.cos(a) * rOuter;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      for (let i = segs; i >= 0; i--) {
        const a = -arcAngle / 2 + (arcAngle * i) / segs;
        shape.lineTo(Math.sin(a) * rInner, Math.cos(a) * rInner);
      }
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
      });
      // Rotate shape XY plane onto XZ ground plane while preserving +Z orientation
      geo.rotateX(Math.PI / 2);
      // Shift upward so top of tier t sits at (t + 1) * riserHeight
      geo.translate(0, (t + 1) * riserHeight, 0);
      geo.computeVertexNormals();
      return geo;
    });
  }, [tiers, radius, riserDepth, riserHeight, arcAngle]);

  useEffect(() => {
    return () => {
      riserGeometries.forEach((g) => g.dispose());
    };
  }, [riserGeometries]);

  const totalSeats = tiers * seatsPerBank * 2;

  useEffect(() => {
    const mesh = seatMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    let idx = 0;

    for (let t = 0; t < tiers; t++) {
      const r = radius + t * riserDepth + riserDepth * 0.45;
      const y = (t + 1) * riserHeight + 0.22;

      for (const side of [-1, 1] as const) {
        const startA = side === -1 ? -arcAngle / 2 + 0.02 : aisleHalfWidth;
        const endA = side === -1 ? -aisleHalfWidth : arcAngle / 2 - 0.02;

        for (let s = 0; s < seatsPerBank; s++) {
          const frac = seatsPerBank === 1 ? 0.5 : s / (seatsPerBank - 1);
          const angle = THREE.MathUtils.lerp(startA, endA, frac);
          dummy.position.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
          dummy.rotation.set(0, angle, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(idx++, dummy.matrix);
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [tiers, seatsPerBank, arcAngle, radius, totalSeats]);

  return (
    <group name={name} position={position} rotation={[0, rotationY, 0]} visible={visible && opacity > 0.02}>
      {riserGeometries.map((geo, t) => (
        <mesh key={t} geometry={geo} material={materials.concrete} castShadow receiveShadow />
      ))}

      {/* Central stair treads aligned along +Z */}
      {Array.from({ length: tiers * 2 }).map((_, step) => {
        const frac = (step + 0.5) / (tiers * 2);
        const r = radius + frac * tiers * riserDepth;
        const y = frac * tiers * riserHeight + 0.08;
        return (
          <mesh key={step} position={[0, y, r]} material={materials.concrete}>
            <boxGeometry args={[1.05, 0.16, riserDepth * 0.55]} />
          </mesh>
        );
      })}

      {/* Instanced dark charcoal stadium seats */}
      <instancedMesh
        ref={seatMeshRef}
        args={[undefined, undefined, totalSeats]}
        material={materials.seat}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.46, 0.44, 0.34]} />
      </instancedMesh>
    </group>
  );
}
