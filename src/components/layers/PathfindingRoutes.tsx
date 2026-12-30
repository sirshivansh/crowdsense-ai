import { Line } from '@react-three/drei';
import { useScrollRig } from '@/stores/scrollRigStore';
import type { PathfindingRoute } from '@/types/crowd';

interface PathfindingRoutesProps {
  routes: PathfindingRoute[];
}

/**
 * L3 Pathfinding Routes: renders active Dijkstra routes using @react-three/drei's
 * <Line> (avoids SVG <line> clash, unsupported WebGL linewidth, and material leaks).
 */
export function PathfindingRoutes({ routes }: PathfindingRoutesProps) {
  const overlayWeight = useScrollRig((s) => s.layerWeights.overlay);
  const visible = routes.length > 0 && Math.max(overlayWeight, 0.9) > 0.02;

  if (!visible) return null;

  return (
    <group name="layer_pathfinding_routes">
      {routes.map((route) => {
        if (route.waypoints.length < 2) return null;
        const pts: Array<[number, number, number]> = route.waypoints.map((w) => [w.x, w.y, w.z]);
        const color =
          route.status === 'blocked'
            ? '#ef4444'
            : route.status === 'congested'
              ? '#f59e0b'
              : '#22d3ee';

        const start = pts[0];
        const end = pts[pts.length - 1];

        return (
          <group key={route.id}>
            <Line points={pts} color={color} lineWidth={3.5} transparent opacity={0.95} />
            <mesh position={start}>
              <sphereGeometry args={[0.52, 16, 16]} />
              <meshBasicMaterial color="#38bdf8" />
            </mesh>
            <mesh position={end}>
              <sphereGeometry args={[0.62, 16, 16]} />
              <meshBasicMaterial color={color} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
