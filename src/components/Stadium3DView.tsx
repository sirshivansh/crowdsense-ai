import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { ScrollCameraRig } from './ScrollCameraRig';
import { Stadium } from './Stadium';
import { CrowdHUD } from './hud/CrowdHUD';
import { useCrowdStore } from '@/stores/crowdStore';
import { LAYER_META, LAYER_ORDER, useScrollRig } from '@/stores/scrollRigStore';

function isWebGLAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

interface BoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}
interface BoundaryState {
  hasError: boolean;
}

class WebGLErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[Stadium3D] WebGL render error, showing fallback:', error.message, info.componentStack);
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export interface Stadium3DViewProps {
  onFallbackTo2D?: () => void;
  onInspectZone?: (zoneId: string) => void;
}

/**
 * Drop-in 3D Stadium Digital Twin view with:
 * - Decoupled scroll-rig camera & 4 architectural layers
 * - Direct layer jump pills + smooth depth scrubber
 * - Interactive CrowdHUD (alerts & zone inspection preserved across scroll)
 * - Automatic WebGL availability / error / context-lost fallback
 */
export function Stadium3DView({ onFallbackTo2D, onInspectZone }: Stadium3DViewProps) {
  const zones = useCrowdStore((s) => s.zones);
  const heatmap = useCrowdStore((s) => s.heatmap);
  const routes = useCrowdStore((s) => s.routes);
  const selectedZoneId = useCrowdStore((s) => s.selectedZoneId);
  const selectZone = useCrowdStore((s) => s.selectZone);
  const acknowledgeAlert = useCrowdStore((s) => s.acknowledgeAlert);

  const progress = useScrollRig((s) => s.progress);
  const activeLayer = useScrollRig((s) => s.activeLayer);
  const setProgress = useScrollRig((s) => s.setProgress);
  const jumpToLayer = useScrollRig((s) => s.jumpToLayer);

  const [webglOk, setWebglOk] = useState<boolean>(() => isWebGLAvailable());
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    setWebglOk(isWebGLAvailable());
  }, []);

  const fallbackUI = (
    <div className="webgl-fallback" role="status">
      <h3>3D WebGL View Unavailable</h3>
      <p>Your browser or GPU context does not support WebGL right now. The full 2D SVG Digital Twin remains available.</p>
      {onFallbackTo2D && (
        <button type="button" className="primary-btn" style={{ width: 'auto' }} onClick={onFallbackTo2D}>
          Switch to 2D Digital Twin
        </button>
      )}
    </div>
  );

  if (!webglOk || contextLost) {
    return fallbackUI;
  }

  return (
    <div
      className="stadium-3d-shell"
      onWheel={(e) => {
        // Gentle scroll-wheel layer scrubbing inside the 3D viewport
        const next = Math.max(0, Math.min(1, progress + (e.deltaY > 0 ? 0.06 : -0.06)));
        if (next !== progress) {
          e.preventDefault();
          setProgress(next);
        }
      }}
    >
      <WebGLErrorBoundary fallback={fallbackUI}>
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, 32, 58], fov: 44, near: 0.1, far: 220 }}
          gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setContextLost(true);
            });
          }}
          style={{ position: 'absolute', inset: 0 }}
        >
          <color attach="background" args={['#06090f']} />
          <fog attach="fog" args={['#06090f', 48, 175]} />
          <ambientLight intensity={0.35} />
          <hemisphereLight args={['#1e3a5f', '#070b12', 0.65]} />
          <directionalLight position={[18, 34, 24]} intensity={0.95} color="#dbeafe" castShadow />

          <ScrollCameraRig />
          <Stadium
            crowdData={{ zones, heatmap, routes, selectedZoneId }}
            onSelectZone={(zoneId) => selectZone(zoneId)}
          />
        </Canvas>
      </WebGLErrorBoundary>

      <CrowdHUD
        onAckAlert={acknowledgeAlert}
        onInspectZone={onInspectZone}
      />

      {/* Layer Scrubber Bar */}
      <div className="layer-scrubber" role="group" aria-label="3D architectural layers">
        <div className="layer-pills">
          {LAYER_ORDER.map((layerKey) => (
            <button
              key={layerKey}
              type="button"
              className={`layer-pill ${activeLayer === layerKey ? 'active' : ''}`}
              onClick={() => jumpToLayer(layerKey)}
            >
              {LAYER_META[layerKey].shortLabel}
            </button>
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={progress}
          onChange={(e) => setProgress(Number(e.target.value))}
          aria-label="Scroll through 3D stadium architectural layers"
          className="layer-range"
        />
      </div>
    </div>
  );
}
