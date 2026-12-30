import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { STADIUM_DIM, getDensityColor } from '../constants';
import { createSignTexture } from '../textures';
import { useCrowdStore } from '../../store/useCrowdStore';
import { useScrollStore } from '../../store/useScrollStore';

const _dummy = new THREE.Object3D();

export function ConcourseLayer() {
  const visible = useScrollStore((s) => s.layers.concourse);
  const theme = useScrollStore((s) => s.theme);
  const zones = useCrowdStore((s) => s.zones);
  const waitTimes = useCrowdStore((s) => s.waitTimes);
  const blockedZones = useCrowdStore((s) => s.blockedZones);
  const isDark = theme === 'dark';

  const patronsRef = useRef<THREE.InstancedMesh>(null);
  const pillarsRef = useRef<THREE.InstancedMesh>(null);

  const foodSign = useMemo(() => createSignTexture('FOOD COURT', 'CONCOURSE L2', '#f5a623', '#090f1b'), []);
  const restSign = useMemo(() => createSignTexture('RESTROOMS', 'NORTH WING', '#2ce0e8', '#090f1b'), []);
  const merchSign = useMemo(() => createSignTexture('MERCH STAND', 'TEAM STORE', '#2ce0e8', '#090f1b'), []);

  useEffect(() => () => {
    foodSign.dispose();
    restSign.dispose();
    merchSign.dispose();
  }, [foodSign, restSign, merchSign]);

  const foodZone = zones.find((z) => z.id === 'food_court');
  const restZone = zones.find((z) => z.id === 'restroom_north');
  const foodBlocked = blockedZones.includes('food_court');
  const restBlocked = blockedZones.includes('restroom_north');
  const merchWait = waitTimes.find((w) => w.id === 'merch')?.time ?? 18;

  const foodColor = getDensityColor(foodZone?.density ?? 0.65, foodBlocked);
  const restColor = getDensityColor(restZone?.density ?? 0.45, restBlocked);
  const merchColor = merchWait >= 18 ? '#f2545b' : merchWait >= 10 ? '#f5a623' : '#18c98f';

  const patronCount = 160;
  const pillarCount = 24;

  useEffect(() => {
    if (pillarsRef.current) {
      for (let i = 0; i < pillarCount; i++) {
        const a = (i / pillarCount) * Math.PI * 2;
        _dummy.position.set(
          Math.cos(a) * (STADIUM_DIM.bowlOuterRx - 1.5),
          2.4,
          Math.sin(a) * (STADIUM_DIM.bowlOuterRz - 1.5)
        );
        _dummy.rotation.set(0, -a, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        pillarsRef.current.setMatrixAt(i, _dummy.matrix);
      }
      pillarsRef.current.instanceMatrix.needsUpdate = true;
      pillarsRef.current.computeBoundingSphere();
    }

    if (patronsRef.current) {
      for (let i = 0; i < patronCount; i++) {
        const a = (i / patronCount) * Math.PI * 2;
        const rJitter = ((i * 37) % 10) * 0.48 - 2.4;
        const x = Math.cos(a) * (46 + rJitter);
        const z = Math.sin(a) * (36.5 + rJitter * 0.8);
        _dummy.position.set(x, 1.05, z);
        _dummy.rotation.set(0, a + Math.PI / 2, 0);
        _dummy.scale.set(0.85, 0.88 + ((i * 13) % 5) * 0.05, 0.85);
        _dummy.updateMatrix();
        patronsRef.current.setMatrixAt(i, _dummy.matrix);
      }
      patronsRef.current.instanceMatrix.needsUpdate = true;
      patronsRef.current.computeBoundingSphere();
    }
  }, []);

  if (!visible) return null;

  return (
    <group name="L2-concourse-facilities">
      {/* Concourse Deck Corridor Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.56, 0]} receiveShadow>
        <ringGeometry args={[38.5, 53.5, 72]} />
        <meshStandardMaterial
          color={isDark ? '#121b2c' : '#d2dbe6'}
          roughness={0.76}
          metalness={0.16}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Structural Concourse Pillars */}
      <instancedMesh ref={pillarsRef} args={[undefined, undefined, pillarCount]} castShadow>
        <cylinderGeometry args={[0.48, 0.56, 4.4, 10]} />
        <meshStandardMaterial color={isDark ? '#3a4659' : '#94a3b8'} roughness={0.4} metalness={0.68} />
      </instancedMesh>

      {/* FOOD COURT Pavilion */}
      <group position={[34, 0.6, 25.5]} rotation={[0, -0.58, 0]}>
        <mesh position={[0, 1.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[12.5, 3.6, 6.8]} />
          <meshStandardMaterial color={isDark ? '#162133' : '#dfe7f0'} roughness={0.48} metalness={0.4} />
        </mesh>
        <mesh position={[0, 1.15, 3.5]}>
          <boxGeometry args={[11.2, 1.4, 0.5]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#f5a623"
            emissiveIntensity={isDark ? 0.85 : 0.35}
          />
        </mesh>
        <mesh position={[0, 3.9, 3.52]}>
          <planeGeometry args={[8.4, 1.7]} />
          <meshStandardMaterial
            map={foodSign}
            emissive={foodColor}
            emissiveMap={foodSign}
            emissiveIntensity={isDark ? 0.8 : 0.4}
          />
        </mesh>
        <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[7.1, 8.2, 32]} />
          <meshStandardMaterial
            color={foodColor}
            emissive={foodColor}
            emissiveIntensity={foodBlocked ? 1.8 : 0.9}
            transparent
            opacity={0.7}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* RESTROOMS (NORTH) Pavilion */}
      <group position={[-34, 0.6, -25.5]} rotation={[0, Math.PI - 0.58, 0]}>
        <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
          <boxGeometry args={[10.5, 3.4, 5.8]} />
          <meshStandardMaterial color={isDark ? '#162133' : '#dfe7f0'} roughness={0.5} metalness={0.36} />
        </mesh>
        <mesh position={[0, 3.65, 3.02]}>
          <planeGeometry args={[7.6, 1.55]} />
          <meshStandardMaterial
            map={restSign}
            emissive={restColor}
            emissiveMap={restSign}
            emissiveIntensity={isDark ? 0.78 : 0.38}
          />
        </mesh>
        <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[6.0, 7.0, 32]} />
          <meshStandardMaterial
            color={restColor}
            emissive={restColor}
            emissiveIntensity={restBlocked ? 1.8 : 0.85}
            transparent
            opacity={0.68}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* MERCH STAND Kiosk */}
      <group position={[34, 0.6, -25.5]} rotation={[0, Math.PI + 0.58, 0]}>
        <mesh position={[0, 1.7, 0]} castShadow receiveShadow>
          <boxGeometry args={[9.8, 3.2, 5.4]} />
          <meshStandardMaterial color={isDark ? '#162133' : '#dae3ee'} roughness={0.48} metalness={0.42} />
        </mesh>
        <mesh position={[0, 3.45, 2.82]}>
          <planeGeometry args={[7.2, 1.48]} />
          <meshStandardMaterial
            map={merchSign}
            emissive={merchColor}
            emissiveMap={merchSign}
            emissiveIntensity={isDark ? 0.76 : 0.38}
          />
        </mesh>
      </group>

      {/* Instanced Concourse Patrons (compact grounded silhouettes) */}
      <instancedMesh ref={patronsRef} args={[undefined, undefined, patronCount]}>
        <cylinderGeometry args={[0.22, 0.28, 0.9, 6]} />
        <meshStandardMaterial color={isDark ? '#9aa8bd' : '#334155'} roughness={0.62} metalness={0.14} />
      </instancedMesh>
    </group>
  );
}
