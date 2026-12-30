import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { KEYFRAMES, useScrollRig } from '@/stores/scrollRigStore';

export interface ScrollCameraRigProps {
  /** Optional external scrollable element. When omitted, camera reacts to scrollRigStore progress. */
  container?: HTMLElement | null;
}

/**
 * Decoupled camera rig that smoothly interpolates between architectural layer
 * keyframes driven solely by scrollRigStore. Respects prefers-reduced-motion.
 */
export function ScrollCameraRig({ container }: ScrollCameraRigProps) {
  // Individual selectors prevent Zustand v5 infinite re-renders
  const activeLayer = useScrollRig((s) => s.activeLayer);
  const setScroll = useScrollRig((s) => s.setScroll);
  const { camera } = useThree();

  const currentTarget = useRef(new THREE.Vector3(0, 0, 0));
  const desiredPos = useRef(new THREE.Vector3(...KEYFRAMES.exterior.pos));
  const desiredTarget = useRef(new THREE.Vector3(...KEYFRAMES.exterior.target));
  const reducedMotion = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      reducedMotion.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }, []);

  useEffect(() => {
    if (!container) return;
    const onScroll = () => {
      const max = container.scrollHeight - container.clientHeight;
      setScroll(container.scrollTop, max);
    };
    onScroll();
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [container, setScroll]);

  useFrame((_, delta) => {
    const kf = KEYFRAMES[activeLayer];
    desiredPos.current.set(...kf.pos);
    desiredTarget.current.set(...kf.target);

    if (reducedMotion.current) {
      camera.position.copy(desiredPos.current);
      currentTarget.current.copy(desiredTarget.current);
    } else {
      const step = Math.min(delta, 0.05) * 3.2;
      camera.position.lerp(desiredPos.current, step);
      currentTarget.current.lerp(desiredTarget.current, step);
    }

    camera.lookAt(currentTarget.current);
    camera.updateMatrixWorld();
  });

  return null;
}
