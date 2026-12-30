import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { sampleCameraKeyframe } from './constants';
import { useScrollStore } from '../store/useScrollStore';

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

/**
 * Smoothly interpolates the 3D camera along the 7-scene storyboard timeline
 * with responsive FOV widening on narrow/portrait screens so the stadium
 * always stays framed cleanly across phones, tablets, and split panes.
 */
export function ScrollCameraRig() {
  const { camera, size } = useThree();
  const freeOrbit = useScrollStore((s) => s.freeOrbit);
  const reducedMotion = useScrollStore((s) => s.reducedMotion);
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const targetVecRef = useRef(new THREE.Vector3(-12, 6, 0));

  useFrame((_, delta) => {
    if (freeOrbit) return;
    const dt = Math.min(delta, 0.05);
    const progress = useScrollStore.getState().scrollProgress;
    const kf = sampleCameraKeyframe(progress);
    const aspect = size.width / Math.max(1, size.height);

    // Center target horizontally on narrow viewports so the stadium stays visible above the bottom card
    const targetX = aspect < 0.9 ? 0 : kf.target[0] * Math.min(1, (aspect - 0.85) * 1.4);
    _desiredPos.set(kf.position[0], kf.position[1], kf.position[2]);
    _desiredTarget.set(targetX, kf.target[1], kf.target[2]);

    const lambda = reducedMotion ? 24 : 5.2;
    const factor = 1 - Math.exp(-lambda * dt);

    camera.position.lerp(_desiredPos, factor);
    targetVecRef.current.lerp(_desiredTarget, factor);
    camera.lookAt(targetVecRef.current);

    if (camera instanceof THREE.PerspectiveCamera) {
      // Widen FOV gracefully on portrait/narrow screens so stadium doesn't crop
      const fovBoost = aspect < 1.15 ? (1.15 - aspect) * 28 : 0;
      const desiredFov = Math.min(62, kf.fov + fovBoost);
      const nextFov = THREE.MathUtils.damp(camera.fov, desiredFov, lambda, dt);
      if (Math.abs(nextFov - camera.fov) > 0.01) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
    }
  });

  if (freeOrbit) {
    return (
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={18}
        maxDistance={190}
        maxPolarAngle={Math.PI * 0.48}
        target={[0, 6, 0]}
      />
    );
  }

  return null;
}
