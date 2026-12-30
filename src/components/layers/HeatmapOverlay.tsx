import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useScrollRig } from '@/stores/scrollRigStore';
import type { HeatmapPoint } from '@/types/crowd';

interface HeatmapOverlayProps {
  points: HeatmapPoint[];
  selectedZoneId: string | null;
  onSelectZone?: (zoneId: string) => void;
}

const VERTEX_SHADER = /* glsl */ `
  attribute float density;
  varying float vDensity;
  uniform float uPixelRatio;
  uniform float uScale;

  void main() {
    vDensity = density;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp((38.0 + density * 92.0) * uScale * uPixelRatio / max(1.0, -mvPosition.z), 8.0, 140.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uOpacity;
  varying float vDensity;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float dist = length(centered);
    if (dist > 0.5) discard;

    float radial = smoothstep(0.5, 0.0, dist);
    float glow = smoothstep(0.1, 0.9, vDensity);

    vec3 low = vec3(0.06, 0.72, 0.50);   // emerald
    vec3 mid = vec3(0.96, 0.62, 0.05);   // amber
    vec3 high = vec3(0.94, 0.27, 0.27);  // rose-red

    vec3 color = vDensity < 0.55
      ? mix(low, mid, vDensity / 0.55)
      : mix(mid, high, (vDensity - 0.55) / 0.45);

    float pulse = 0.85 + 0.15 * sin(uTime * 2.8 + vDensity * 9.0);
    float alpha = radial * radial * (0.35 + glow * 0.65) * uOpacity * pulse;

    gl_FragColor = vec4(color * uIntensity, alpha);
  }
`;

/**
 * L3 Heatmap Overlay: custom GLSL shader points with proper attribute
 * declaration, live uTime uniform animation, AdditiveBlending, and full disposal.
 */
export function HeatmapOverlay({ points, selectedZoneId, onSelectZone }: HeatmapOverlayProps) {
  const overlayWeight = useScrollRig((s) => s.layerWeights.overlay);
  const effectiveOpacity = Math.max(0.45, overlayWeight);
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 1.25 },
      uOpacity: { value: 1 },
      uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
      uScale: { value: 16.0 },
    }),
    []
  );

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const count = points.length;
    const positions = new Float32Array(count * 3);
    const densities = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const p = points[i];
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      densities[i] = Math.max(0, Math.min(1, p.density));
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('density', new THREE.BufferAttribute(densities, 1));
    geo.computeBoundingSphere();
    return geo;
  }, [points]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame((_, delta) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value += Math.min(delta, 0.05);
      matRef.current.uniforms.uOpacity.value = effectiveOpacity;
    }
  });

  // One clickable anchor beacon per unique zone centroid
  const anchors = useMemo(() => points.filter((p) => p.id.endsWith('-core')), [points]);

  return (
    <group name="layer_heatmap_overlay" visible={effectiveOpacity > 0.02}>
      {points.length > 0 && (
        <points geometry={geometry}>
          <shaderMaterial
            ref={matRef}
            vertexShader={VERTEX_SHADER}
            fragmentShader={FRAGMENT_SHADER}
            uniforms={uniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      )}

      {/* Clickable zone selection pillars */}
      {anchors.map((a) => {
        const isSelected = a.zoneId === selectedZoneId;
        const color = a.blocked
          ? '#ef4444'
          : a.density >= 0.75
            ? '#ef4444'
            : a.density >= 0.45
              ? '#f59e0b'
              : '#10b981';

        return (
          <mesh
            key={a.zoneId}
            position={[a.x, a.y + 0.5, a.z]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectZone?.(a.zoneId);
            }}
          >
            <cylinderGeometry args={[isSelected ? 0.65 : 0.42, isSelected ? 0.65 : 0.42, isSelected ? 2.4 : 1.4, 16]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={isSelected ? 1.5 : 0.65}
              transparent
              opacity={isSelected ? 0.85 : 0.45 * effectiveOpacity}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}
