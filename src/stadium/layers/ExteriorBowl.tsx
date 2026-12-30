import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { STADIUM_DIM, sampleCameraKeyframe } from '../constants';
import { createPlazaGridTexture, createSignTexture } from '../textures';
import { useScrollStore } from '../../store/useScrollStore';
import { useCrowdStore } from '../../store/useCrowdStore';
import { useFrame } from '@react-three/fiber';

const _dummy = new THREE.Object3D();

/**
 * Helper: builds an elliptical ring ExtrudeGeometry in XZ plane (extruded along Y).
 * Local Y spans [-bevelThickness, thickness + bevelThickness].
 */
function buildEllipticalRingGeometry(
  outerRx: number,
  outerRz: number,
  innerRx: number,
  innerRz: number,
  thickness: number,
  segments = 80,
  bevelThickness = 0.25
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * outerRx;
    const y = Math.sin(a) * outerRz;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const hole = new THREE.Path();
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * innerRx;
    const y = Math.sin(a) * innerRz;
    if (i === 0) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevelThickness > 0,
    bevelThickness,
    bevelSize: bevelThickness,
    bevelSegments: 2,
    curveSegments: segments,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

const FLOODLIGHT_BANKS: Array<{ pos: [number, number, number]; coneRot: [number, number, number] }> = [
  { pos: [-30, 1.4, -22], coneRot: [0.48, 0, -0.56] },
  { pos: [30, 1.4, -22], coneRot: [0.48, 0, 0.56] },
  { pos: [-30, 1.4, 22], coneRot: [-0.48, 0, -0.56] },
  { pos: [30, 1.4, 22], coneRot: [-0.48, 0, 0.56] },
];

export function ExteriorBowl() {
  const theme = useScrollStore((s) => s.theme);
  const visible = useScrollStore((s) => s.layers.exterior);
  const mode = useCrowdStore((s) => s.mode);
  const isDark = theme === 'dark';
  const isEmergency = mode === 'emergency';

  const roofGroupRef = useRef<THREE.Group>(null);
  const facadeGlassRef = useRef<THREE.MeshStandardMaterial>(null);
  const roofShellMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const accentRingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ribsRef = useRef<THREE.InstancedMesh>(null);
  const ledStripsRef = useRef<THREE.InstancedMesh>(null);
  const ribCapsRef = useRef<THREE.InstancedMesh>(null);
  const trussesRef = useRef<THREE.InstancedMesh>(null);
  const skylineRef = useRef<THREE.InstancedMesh>(null);

  const plazaTexture = useMemo(() => createPlazaGridTexture(isDark), [isDark]);
  const mainSignTex = useMemo(
    () => createSignTexture('CROWDSENSE AI', 'STADIUM DIGITAL TWIN', '#2ce0e8', '#090f1b'),
    []
  );

  useEffect(() => () => plazaTexture.dispose(), [plazaTexture]);
  useEffect(() => () => mainSignTex.dispose(), [mainSignTex]);

  const roofGeo = useMemo(
    () =>
      buildEllipticalRingGeometry(
        STADIUM_DIM.roofOuterRx,
        STADIUM_DIM.roofOuterRz,
        STADIUM_DIM.roofInnerRx,
        STADIUM_DIM.roofInnerRz,
        0.9,
        72,
        0.22
      ),
    []
  );

  const oculusRimGeo = useMemo(
    () =>
      buildEllipticalRingGeometry(
        STADIUM_DIM.roofInnerRx + 0.9,
        STADIUM_DIM.roofInnerRz + 0.75,
        STADIUM_DIM.roofInnerRx - 0.1,
        STADIUM_DIM.roofInnerRz - 0.1,
        0.4,
        72,
        0.08
      ),
    []
  );

  // Outer concrete plinth ring — true inner hole well outside pitch so pitch at y=0.52 is 100% unobstructed.
  // Positioned at y=-0.42 so top surface (y = -0.42 + 0.4 + 0.2 = 0.18) sits cleanly beneath apron/pitch.
  const plinthGeo = useMemo(
    () =>
      buildEllipticalRingGeometry(
        STADIUM_DIM.facadeRx + 9,
        STADIUM_DIM.facadeRz + 9,
        STADIUM_DIM.bowlInnerRx - 1.5,
        STADIUM_DIM.bowlInnerRz - 1.5,
        0.4,
        72,
        0.2
      ),
    []
  );

  const facadeWallGeo = useMemo(
    () =>
      buildEllipticalRingGeometry(
        STADIUM_DIM.facadeRx,
        STADIUM_DIM.facadeRz,
        STADIUM_DIM.facadeRx - 0.65,
        STADIUM_DIM.facadeRz - 0.65,
        STADIUM_DIM.facadeHeight - 1.8,
        72,
        0.1
      ),
    []
  );

  const ribCount = STADIUM_DIM.facadeRibCount;
  const trussCount = 36;
  const skylineCount = 68;

  useEffect(() => {
    if (ribsRef.current) {
      for (let i = 0; i < ribCount; i++) {
        const a = (i / ribCount) * Math.PI * 2;
        const x = Math.cos(a) * (STADIUM_DIM.facadeRx + 0.4);
        const z = Math.sin(a) * (STADIUM_DIM.facadeRz + 0.4);
        _dummy.position.set(x, STADIUM_DIM.facadeHeight * 0.5, z);
        _dummy.rotation.set(0, -a, 0.11);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        ribsRef.current.setMatrixAt(i, _dummy.matrix);
      }
      ribsRef.current.instanceMatrix.needsUpdate = true;
      ribsRef.current.computeBoundingSphere();
    }

    if (ledStripsRef.current) {
      for (let i = 0; i < ribCount; i++) {
        const a = (i / ribCount) * Math.PI * 2;
        const x = Math.cos(a) * (STADIUM_DIM.facadeRx + 0.96);
        const z = Math.sin(a) * (STADIUM_DIM.facadeRz + 0.96);
        _dummy.position.set(x, STADIUM_DIM.facadeHeight * 0.48, z);
        _dummy.rotation.set(0, -a, 0.11);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        ledStripsRef.current.setMatrixAt(i, _dummy.matrix);
      }
      ledStripsRef.current.instanceMatrix.needsUpdate = true;
      ledStripsRef.current.computeBoundingSphere();
    }

    if (ribCapsRef.current) {
      for (let i = 0; i < ribCount; i++) {
        const a = (i / ribCount) * Math.PI * 2;
        const x = Math.cos(a) * (STADIUM_DIM.facadeRx + 0.22);
        const z = Math.sin(a) * (STADIUM_DIM.facadeRz + 0.22);
        _dummy.position.set(x, STADIUM_DIM.facadeHeight - 0.1, z);
        _dummy.rotation.set(0, -a, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        ribCapsRef.current.setMatrixAt(i, _dummy.matrix);
      }
      ribCapsRef.current.instanceMatrix.needsUpdate = true;
      ribCapsRef.current.computeBoundingSphere();
    }

    if (trussesRef.current) {
      for (let i = 0; i < trussCount; i++) {
        const a = (i / trussCount) * Math.PI * 2;
        const midRx = (STADIUM_DIM.roofInnerRx + STADIUM_DIM.roofOuterRx) * 0.5;
        const midRz = (STADIUM_DIM.roofInnerRz + STADIUM_DIM.roofOuterRz) * 0.5;
        const x = Math.cos(a) * midRx;
        const z = Math.sin(a) * midRz;
        const dx = Math.cos(a) * (STADIUM_DIM.roofOuterRx - STADIUM_DIM.roofInnerRx);
        const dz = Math.sin(a) * (STADIUM_DIM.roofOuterRz - STADIUM_DIM.roofInnerRz);
        const span = Math.sqrt(dx * dx + dz * dz);
        _dummy.position.set(x, 1.2, z);
        _dummy.rotation.set(0, -Math.atan2(dz, dx), 0);
        _dummy.scale.set(span, 1, 1);
        _dummy.updateMatrix();
        trussesRef.current.setMatrixAt(i, _dummy.matrix);
      }
      trussesRef.current.instanceMatrix.needsUpdate = true;
      trussesRef.current.computeBoundingSphere();
    }

    if (skylineRef.current) {
      for (let i = 0; i < skylineCount; i++) {
        const a = (i / skylineCount) * Math.PI * 2;
        const seed = Math.abs(Math.sin(i * 12.9898 + 4.1414) * 43758.5453) % 1;
        const seed2 = Math.abs(Math.sin(i * 78.233 + 1.13) * 43758.5453) % 1;
        const dist = 136 + seed * 76;
        const h = 8 + seed2 * 30;
        const w = 7 + seed * 8;
        const d = 7 + seed2 * 8;
        _dummy.position.set(Math.cos(a) * dist, h * 0.5 - 0.15, Math.sin(a) * dist);
        _dummy.rotation.set(0, a + 0.3, 0);
        _dummy.scale.set(w, h, d);
        _dummy.updateMatrix();
        skylineRef.current.setMatrixAt(i, _dummy.matrix);
      }
      skylineRef.current.instanceMatrix.needsUpdate = true;
      skylineRef.current.computeBoundingSphere();
    }
  }, []);

  useEffect(() => {
    return () => {
      roofGeo.dispose();
      oculusRimGeo.dispose();
      plinthGeo.dispose();
      facadeWallGeo.dispose();
    };
  }, [roofGeo, oculusRimGeo, plinthGeo, facadeWallGeo]);

  const liftCurrentRef = useRef(0);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const { scrollProgress, explodeOverride } = useScrollStore.getState();
    const kf = sampleCameraKeyframe(scrollProgress);
    const targetLift = explodeOverride !== null ? explodeOverride : kf.roofLift;
    liftCurrentRef.current = THREE.MathUtils.damp(liftCurrentRef.current, targetLift, 5, dt);

    if (roofGroupRef.current) {
      roofGroupRef.current.position.y = STADIUM_DIM.roofHeight + liftCurrentRef.current * 24;
    }

    const targetRoofOp = explodeOverride !== null ? Math.max(0.16, 1 - explodeOverride * 0.82) : kf.roofOpacity;
    if (roofShellMatRef.current) {
      roofShellMatRef.current.opacity = THREE.MathUtils.damp(
        roofShellMatRef.current.opacity,
        targetRoofOp,
        5,
        dt
      );
      roofShellMatRef.current.transparent = roofShellMatRef.current.opacity < 0.98;
    }

    const targetFacadeOp =
      explodeOverride !== null ? Math.max(0.22, 1 - explodeOverride * 0.72) : kf.facadeOpacity;
    if (facadeGlassRef.current) {
      facadeGlassRef.current.opacity = THREE.MathUtils.damp(
        facadeGlassRef.current.opacity,
        targetFacadeOp * (isDark ? 0.44 : 0.36),
        5,
        dt
      );
    }

    if (accentRingMatRef.current) {
      const targetColor = isEmergency ? '#f2545b' : isDark ? '#2ce0e8' : '#0891b2';
      accentRingMatRef.current.color.lerp(new THREE.Color(targetColor), dt * 4);
      accentRingMatRef.current.emissive.lerp(new THREE.Color(targetColor), dt * 4);
      accentRingMatRef.current.emissiveIntensity = isEmergency ? 2.0 : isDark ? 1.05 : 0.55;
    }
  });

  if (!visible) return null;

  const accentHex = isEmergency ? '#f2545b' : isDark ? '#2ce0e8' : '#0891b2';
  const amberHex = isEmergency ? '#f2545b' : '#f5a623';
  const concreteColor = isDark ? '#1a2333' : '#c6d0dd';
  const ribColor = isDark ? '#3a4659' : '#8d9bae';

  return (
    <group name="L0-exterior-bowl">
      {/* Ground Plaza extending into horizon fog */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, 0]} receiveShadow>
        <planeGeometry args={[540, 540]} />
        <meshStandardMaterial
          map={plazaTexture}
          roughness={isDark ? 0.88 : 0.92}
          metalness={isDark ? 0.12 : 0.04}
        />
      </mesh>

      {/* Outer Architectural Concrete Plinth Ring (top y=0.18, never occludes pitch at y=0.52) */}
      <mesh geometry={plinthGeo} position={[0, -0.42, 0]} receiveShadow>
        <meshStandardMaterial color={isDark ? '#101826' : '#bcc6d4'} roughness={0.82} metalness={0.14} />
      </mesh>

      {/* Outer Glazed Facade Curtain Wall */}
      <mesh geometry={facadeWallGeo} position={[0, 1.0, 0]}>
        <meshStandardMaterial
          ref={facadeGlassRef}
          color={isDark ? '#16253a' : '#8da9c4'}
          roughness={0.22}
          metalness={0.58}
          transparent
          opacity={0.42}
          depthWrite={false}
        />
      </mesh>

      {/* 48 Slim Brushed-Titanium Exterior Facade Fins */}
      <instancedMesh ref={ribsRef} args={[undefined, undefined, ribCount]} castShadow receiveShadow>
        <boxGeometry args={[0.72, STADIUM_DIM.facadeHeight, 1.15]} />
        <meshStandardMaterial color={ribColor} roughness={0.36} metalness={0.78} />
      </instancedMesh>

      {/* Razor-thin Phosphor-Cyan Edge Slits along fins (no neon fence glare) */}
      <instancedMesh ref={ledStripsRef} args={[undefined, undefined, ribCount]}>
        <boxGeometry args={[0.08, STADIUM_DIM.facadeHeight - 3.6, 0.1]} />
        <meshStandardMaterial
          color={accentHex}
          emissive={accentHex}
          emissiveIntensity={isEmergency ? 1.6 : isDark ? 0.75 : 0.35}
          roughness={0.3}
          metalness={0.2}
          toneMapped={false}
        />
      </instancedMesh>

      {/* Warm Aerospace Amber Upper Rib Node Caps */}
      <instancedMesh ref={ribCapsRef} args={[undefined, undefined, ribCount]}>
        <boxGeometry args={[0.55, 0.24, 0.75]} />
        <meshStandardMaterial
          color={amberHex}
          emissive={amberHex}
          emissiveIntensity={isDark ? 0.85 : 0.4}
          roughness={0.28}
        />
      </instancedMesh>

      {/* Sleek Flush Roof-Edge Fascia Signage (south-east & north-west crown, zero gate/HUD clipping) */}
      <group position={[0, STADIUM_DIM.roofHeight - 1.1, STADIUM_DIM.roofOuterRz + 0.35]}>
        <mesh>
          <boxGeometry args={[18, 2.35, 0.36]} />
          <meshStandardMaterial color="#0b111d" roughness={0.45} metalness={0.76} />
        </mesh>
        <mesh position={[0, 0, 0.21]}>
          <planeGeometry args={[17.2, 2.05]} />
          <meshStandardMaterial
            map={mainSignTex}
            emissive="#2ce0e8"
            emissiveMap={mainSignTex}
            emissiveIntensity={isDark ? 0.65 : 0.3}
            roughness={0.4}
          />
        </mesh>
      </group>

      <group position={[0, STADIUM_DIM.roofHeight - 1.1, -(STADIUM_DIM.roofOuterRz + 0.35)]} rotation={[0, Math.PI, 0]}>
        <mesh>
          <boxGeometry args={[18, 2.35, 0.36]} />
          <meshStandardMaterial color="#0b111d" roughness={0.45} metalness={0.76} />
        </mesh>
        <mesh position={[0, 0, 0.21]}>
          <planeGeometry args={[17.2, 2.05]} />
          <meshStandardMaterial
            map={mainSignTex}
            emissive="#2ce0e8"
            emissiveMap={mainSignTex}
            emissiveIntensity={isDark ? 0.65 : 0.3}
            roughness={0.4}
          />
        </mesh>
      </group>

      {/* Sweeping Cantilevered Stadium Roof Assembly */}
      <group ref={roofGroupRef} position={[0, STADIUM_DIM.roofHeight, 0]}>
        <mesh geometry={roofGeo} castShadow receiveShadow>
          <meshStandardMaterial
            ref={roofShellMatRef}
            color={isDark ? '#182132' : '#dae2ec'}
            roughness={0.44}
            metalness={0.56}
            transparent={false}
            opacity={1}
          />
        </mesh>

        {/* Structural Radial Steel Trusses */}
        <instancedMesh ref={trussesRef} args={[undefined, undefined, trussCount]}>
          <boxGeometry args={[1, 0.56, 0.44]} />
          <meshStandardMaterial color={isDark ? '#3a485f' : '#64748b'} roughness={0.34} metalness={0.82} />
        </instancedMesh>

        {/* Restrained Inner Roof Oculus Ring */}
        <mesh geometry={oculusRimGeo} position={[0, -0.22, 0]}>
          <meshStandardMaterial
            ref={accentRingMatRef}
            color={accentHex}
            emissive={accentHex}
            emissiveIntensity={isEmergency ? 2.0 : isDark ? 1.05 : 0.55}
            roughness={0.28}
            metalness={0.2}
            toneMapped={false}
          />
        </mesh>

        {/* 4 Corner Roof Floodlight Banks + Subtle Volumetric Cones */}
        {FLOODLIGHT_BANKS.map((bank, idx) => (
          <group key={idx} position={bank.pos}>
            <mesh>
              <boxGeometry args={[6.2, 1.15, 2.0]} />
              <meshStandardMaterial color={concreteColor} roughness={0.4} metalness={0.68} />
            </mesh>
            <mesh position={[0, -0.6, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <planeGeometry args={[5.6, 1.5]} />
              <meshStandardMaterial
                color="#f8fafc"
                emissive={isEmergency ? '#ff9999' : '#ffe8b8'}
                emissiveIntensity={isDark ? 2.2 : 0.9}
                toneMapped={false}
              />
            </mesh>
            {isDark && (
              <mesh position={[0, -10.5, 0]} rotation={bank.coneRot}>
                <coneGeometry args={[13, 24, 24, 1, true]} />
                <meshBasicMaterial
                  color={isEmergency ? '#f2545b' : '#fff3d6'}
                  transparent
                  opacity={isEmergency ? 0.05 : 0.038}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            )}
          </group>
        ))}
      </group>

      {/* Low-poly Surrounding Urban Skyline */}
      <instancedMesh ref={skylineRef} args={[undefined, undefined, skylineCount]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color={isDark ? '#0e1522' : '#c0cad6'}
          roughness={0.82}
          metalness={0.18}
        />
      </instancedMesh>
    </group>
  );
}
