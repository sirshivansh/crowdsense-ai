import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useScrollRig } from '@/stores/scrollRigStore';

/**
 * L0 Exterior Bowl: night stadium shell, perimeter rim ribs, floodlight pylons
 * with proper Object3D SpotLight targets, and the central football pitch.
 */
export function ExteriorBowl() {
  const weight = useScrollRig((s) => s.layerWeights.exterior);
  const floodOpacity = Math.max(0.28, weight); // keep subtle ground/pitch orientation visible at all scroll depths
  const targetRef = useRef<THREE.Object3D>(null);

  const mats = useMemo(() => {
    const ground = new THREE.MeshStandardMaterial({
      color: '#070b12',
      roughness: 0.92,
      metalness: 0.05,
    });
    const shell = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#071120',
      roughness: 0.65,
      metalness: 0.35,
      side: THREE.DoubleSide,
      transparent: true,
    });
    const rim = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      emissive: '#0ea5e9',
      emissiveIntensity: 0.28,
      metalness: 0.6,
      roughness: 0.35,
      transparent: true,
    });
    const pitch = new THREE.MeshStandardMaterial({
      color: '#0d3b2b',
      roughness: 0.88,
      metalness: 0.02,
    });
    const lineMat = new THREE.MeshBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.55,
    });
    const pylon = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.72,
      roughness: 0.32,
      transparent: true,
    });
    const bulb = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
    });
    return { ground, shell, rim, pitch, lineMat, pylon, bulb };
  }, []);

  useEffect(() => {
    mats.shell.opacity = Math.max(0.18, weight);
    mats.rim.opacity = floodOpacity;
    mats.pylon.opacity = floodOpacity;
    mats.bulb.opacity = floodOpacity;
  }, [mats, weight, floodOpacity]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  const pylons: Array<[number, number]> = [
    [-21, -13],
    [21, -13],
    [-21, 13],
    [21, 13],
  ];

  return (
    <group name="layer_exterior_bowl">
      {/* Shared SpotLight target at pitch center */}
      <object3D ref={targetRef} position={[0, 0, 0]} />

      {/* Ground plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} material={mats.ground} receiveShadow>
        <planeGeometry args={[180, 180]} />
      </mesh>

      {/* Central football pitch (aligned with 2D SVG 440x300 mapped onto 44x26 world) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={mats.pitch} receiveShadow>
        <planeGeometry args={[19.4, 13.0]} />
      </mesh>
      {/* Pitch touchline border */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} material={mats.lineMat}>
        <ringGeometry args={[2.25, 2.38, 48]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} material={mats.lineMat}>
        <planeGeometry args={[0.12, 12.2]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, -6.1]} material={mats.lineMat}>
        <planeGeometry args={[18.2, 0.12]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 6.1]} material={mats.lineMat}>
        <planeGeometry args={[18.2, 0.12]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-9.1, 0.04, 0]} material={mats.lineMat}>
        <planeGeometry args={[0.12, 12.32]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[9.1, 0.04, 0]} material={mats.lineMat}>
        <planeGeometry args={[0.12, 12.32]} />
      </mesh>

      {/* Outer oval stadium shell */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={mats.shell} receiveShadow>
        <ringGeometry args={[12.5, 25.5, 64, 1]} />
      </mesh>

      {/* Upper roof canopy rim ring (fades smoothly during zoom-in) */}
      <mesh
        position={[0, 5.2, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[1.28, 0.92, 1]}
        material={mats.rim}
        visible={weight > 0.05}
      >
        <torusGeometry args={[19.2, 0.42, 12, 64]} />
      </mesh>

      {/* Corner floodlight pylons */}
      {pylons.map(([x, z], idx) => (
        <group key={idx} position={[x, 0, z]}>
          <mesh position={[0, 7.5, 0]} material={mats.pylon} castShadow>
            <cylinderGeometry args={[0.24, 0.42, 15, 10]} />
          </mesh>
          <mesh position={[0, 15.1, 0]} material={mats.bulb}>
            <boxGeometry args={[2.2, 0.7, 0.9]} />
          </mesh>
          {idx < 2 && targetRef.current && (
            <spotLight
              position={[0, 15, 0]}
              target={targetRef.current}
              angle={0.48}
              penumbra={0.9}
              intensity={120 * floodOpacity}
              distance={85}
              color="#e0f2fe"
              decay={1.8}
            />
          )}
        </group>
      ))}
    </group>
  );
}
