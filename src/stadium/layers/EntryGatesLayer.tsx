import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { getDensityColor } from '../constants';
import { createSignTexture } from '../textures';
import { useCrowdStore } from '../../store/useCrowdStore';
import { useScrollStore } from '../../store/useScrollStore';

const _dummy = new THREE.Object3D();

interface GateModuleProps {
  id: 'gate_a' | 'gate_b';
  label: string;
  position: [number, number, number];
  direction: -1 | 1;
}

function GateModule({ id, label, position, direction }: GateModuleProps) {
  const theme = useScrollStore((s) => s.theme);
  const reducedMotion = useScrollStore((s) => s.reducedMotion);
  const zone = useCrowdStore((s) => s.zones.find((z) => z.id === id));
  const mode = useCrowdStore((s) => s.mode);
  const isDark = theme === 'dark';

  const density = zone?.density ?? 0.3;
  const colorHex = mode === 'emergency' ? '#18c98f' : getDensityColor(density, false);
  const signTex = useMemo(
    () => createSignTexture(label, mode === 'emergency' ? 'EVACUATION EXIT' : 'ENTRY OPEN', colorHex, '#090f1b'),
    [label, colorHex, mode]
  );
  useEffect(() => () => signTex.dispose(), [signTex]);

  const queueRef = useRef<THREE.InstancedMesh>(null);
  const chevronsRef = useRef<THREE.Group>(null);
  const maxQueue = 42;

  useEffect(() => {
    const mesh = queueRef.current;
    if (!mesh) return;
    const activeCount = Math.max(8, Math.round(maxQueue * Math.min(1, density + 0.15)));
    for (let i = 0; i < maxQueue; i++) {
      if (i < activeCount) {
        const lane = i % 3;
        const row = Math.floor(i / 3);
        const z = (lane - 1) * 4.2 + (((i * 7) % 3) - 1) * 0.42;
        const x = direction * (6.2 + row * 1.45);
        _dummy.position.set(x, 0.72, z);
        _dummy.rotation.set(0, direction === -1 ? Math.PI / 2 : -Math.PI / 2, 0);
        _dummy.scale.set(0.85, 0.9, 0.85);
      } else {
        _dummy.position.set(0, -10, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
      }
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [density, direction]);

  useFrame(({ clock }) => {
    if (reducedMotion || !chevronsRef.current) return;
    const t = clock.getElapsedTime();
    chevronsRef.current.children.forEach((child, idx) => {
      const m = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
      const phase = ((t * 2.2 - idx * 0.45) % 1 + 1) % 1;
      m.emissiveIntensity = 0.35 + Math.pow(1 - phase, 2) * 1.45;
    });
  });

  const facingRotY = direction === -1 ? -Math.PI / 2 : Math.PI / 2;

  return (
    <group position={position} rotation={[0, facingRotY, 0]}>
      {/* Monumental Canopy Roof */}
      <mesh position={[0, 6.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[18.5, 0.9, 6.8]} />
        <meshStandardMaterial color={isDark ? '#182132' : '#cbd5e1'} roughness={0.36} metalness={0.76} />
      </mesh>

      {/* Support Columns */}
      {[-7.8, -2.8, 2.8, 7.8].map((x, idx) => (
        <mesh key={idx} position={[x, 3.0, 0]} castShadow>
          <boxGeometry args={[0.62, 6.0, 0.62]} />
          <meshStandardMaterial color={isDark ? '#425067' : '#64748b'} roughness={0.36} metalness={0.78} />
        </mesh>
      ))}

      {/* Turnstile Pods */}
      {[-5.2, 0, 5.2].map((x, idx) => (
        <group key={idx} position={[x, 0.65, 0]}>
          <mesh castShadow>
            <boxGeometry args={[1.95, 1.1, 2.0]} />
            <meshStandardMaterial color={isDark ? '#0e1522' : '#475569'} roughness={0.38} metalness={0.72} />
          </mesh>
          <mesh position={[0, 0.6, 0]}>
            <boxGeometry args={[2.0, 0.12, 0.24]} />
            <meshStandardMaterial color={colorHex} emissive={colorHex} emissiveIntensity={1.25} toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Crisp Architectural Gate Sign */}
      <mesh position={[0, 6.3, 3.48]}>
        <planeGeometry args={[10.4, 2.15]} />
        <meshStandardMaterial
          map={signTex}
          emissive={colorHex}
          emissiveMap={signTex}
          emissiveIntensity={isDark ? 0.92 : 0.45}
        />
      </mesh>

      {/* Illuminated Floor Inflow Flow Lanes */}
      <group ref={chevronsRef}>
        {[-5.2, 0, 5.2].map((laneX) =>
          [0, 1, 2, 3, 4].map((step) => (
            <mesh
              key={`${laneX}-${step}`}
              position={[laneX, 0.08, 4.4 + step * 3.6]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[2.0, 0.55]} />
              <meshStandardMaterial
                color={colorHex}
                emissive={colorHex}
                emissiveIntensity={0.95}
                roughness={0.25}
                toneMapped={false}
              />
            </mesh>
          ))
        )}
      </group>

      {/* Queued Visitors */}
      <group rotation={[0, -facingRotY, 0]}>
        <instancedMesh ref={queueRef} args={[undefined, undefined, maxQueue]}>
          <cylinderGeometry args={[0.24, 0.3, 0.96, 6]} />
          <meshStandardMaterial color={isDark ? '#cbd5e1' : '#1e293b'} roughness={0.6} metalness={0.12} />
        </instancedMesh>
      </group>
    </group>
  );
}

export function EntryGatesLayer() {
  const visible = useScrollStore((s) => s.layers.gates);
  if (!visible) return null;

  return (
    <group name="L3-entry-gates">
      <GateModule id="gate_a" label="GATE A" position={[-57.5, 0.1, 0]} direction={-1} />
      <GateModule id="gate_b" label="GATE B" position={[57.5, 0.1, 0]} direction={1} />
    </group>
  );
}
