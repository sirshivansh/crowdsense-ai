import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useScrollRig } from '@/stores/scrollRigStore';
import { ConcourseKioskTower, CurvedSeatingBlock } from '@/components/StadiumProps';
import type { ZoneSnapshot } from '@/types/crowd';

interface ConcourseProps {
  zones: ZoneSnapshot[];
}

/**
 * L1 Concourse: inner walkway slab ring, tunnel portals (proper openEnded tuple),
 * glowing wayfinding signage, ConcourseKioskTower props, and CurvedSeatingBlock
 * North & South stands.
 */
export function Concourse({ zones }: ConcourseProps) {
  const rawWeight = useScrollRig((s) => s.layerWeights.concourse);
  const exteriorWeight = useScrollRig((s) => s.layerWeights.exterior);
  // Keep seating & concourse faintly anchored during exterior/overlay views for depth
  const opacity = Math.max(0.32, rawWeight, exteriorWeight * 0.55);

  const mats = useMemo(() => {
    const floor = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.82,
      metalness: 0.15,
      transparent: true,
    });
    const tunnel = new THREE.MeshStandardMaterial({
      color: '#060a10',
      roughness: 0.9,
      side: THREE.DoubleSide,
      transparent: true,
    });
    const sign = new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
    });
    return { floor, tunnel, sign };
  }, []);

  useEffect(() => {
    mats.floor.opacity = opacity;
    mats.tunnel.opacity = opacity;
    mats.sign.opacity = 0.85 * opacity;
  }, [mats, opacity]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  const foodCourt = zones.find((z) => z.id === 'food_court');
  const restroom = zones.find((z) => z.id === 'restroom_north');

  return (
    <group name="layer_concourse" visible={opacity > 0.02}>
      {/* Concourse deck ring */}
      <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.floor} receiveShadow>
        <ringGeometry args={[10.4, 15.8, 48]} />
      </mesh>

      {/* Tunnel portals (fixed openEnded 6th tuple element) */}
      <mesh position={[0, 1.4, -10.8]} rotation={[Math.PI / 2, 0, 0]} material={mats.tunnel}>
        <cylinderGeometry args={[2.1, 2.1, 4.2, 20, 1, true]} />
      </mesh>
      <mesh position={[0, 1.4, 10.8]} rotation={[Math.PI / 2, 0, 0]} material={mats.tunnel}>
        <cylinderGeometry args={[2.1, 2.1, 4.2, 20, 1, true]} />
      </mesh>

      {/* Diegetic concourse signs */}
      <mesh position={[0, 3.3, -9.2]} material={mats.sign}>
        <planeGeometry args={[3.8, 0.55]} />
      </mesh>
      <mesh position={[0, 3.3, 9.2]} rotation={[0, Math.PI, 0]} material={mats.sign}>
        <planeGeometry args={[3.8, 0.55]} />
      </mesh>

      {/* Curved Seating Stands — North (Section 101) & South (Section 205) */}
      <CurvedSeatingBlock
        name="stand_section_101"
        position={[0, 0.08, 0]}
        rotationY={Math.PI}
        tiers={4}
        seatsPerBank={8}
        arcAngle={0.78}
        radius={11.2}
        opacity={opacity}
      />
      <CurvedSeatingBlock
        name="stand_section_205"
        position={[0, 0.08, 0]}
        rotationY={0}
        tiers={4}
        seatsPerBank={8}
        arcAngle={0.78}
        radius={11.2}
        opacity={opacity}
      />

      {/* Concourse Kiosk Towers (status driven by real facility zones) */}
      <ConcourseKioskTower
        name="kiosk_food_court"
        position={[14.2, 0.12, 9.8]}
        rotationY={-Math.PI / 4}
        status={foodCourt && (foodCourt.blocked || foodCourt.density >= 0.75) ? 'alert' : 'ok'}
        opacity={opacity}
      />
      <ConcourseKioskTower
        name="kiosk_restroom_north"
        position={[-14.2, 0.12, -9.8]}
        rotationY={(Math.PI * 3) / 4}
        status={restroom && (restroom.blocked || restroom.density >= 0.75) ? 'alert' : 'ok'}
        opacity={opacity}
      />
    </group>
  );
}
