import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ExteriorBowl } from './layers/ExteriorBowl';
import { StadiumBowl } from './layers/StadiumBowl';
import { ConcourseLayer } from './layers/ConcourseLayer';
import { EntryGatesLayer } from './layers/EntryGatesLayer';
import { DataOverlayLayer } from './layers/DataOverlayLayer';
import { ScrollCameraRig } from './ScrollCameraRig';
import { useScrollStore } from '../store/useScrollStore';
import { useCrowdStore } from '../store/useCrowdStore';
import { StadiumFallback2D } from '../components/ui/StadiumFallback2D';

function detectSoftwareGl(): boolean {
  try {
    const gl =
      document.createElement('canvas').getContext('webgl2') ||
      document.createElement('canvas').getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function StudioEnvironmentAndLighting() {
  const { gl, scene } = useThree();
  const theme = useScrollStore((s) => s.theme);
  const mode = useCrowdStore((s) => s.mode);
  const isDark = theme === 'dark';
  const isEmergency = mode === 'emergency';

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    return () => {
      scene.environment = null;
      envTarget.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  const bgHex = isEmergency && isDark ? '#14090c' : isDark ? '#090d16' : '#eef2f6';
  const fogHex = bgHex;

  return (
    <>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[fogHex, 112, 310]} />

      {/* Warm/Cool balanced aerospace fill */}
      <hemisphereLight
        args={[
          isDark ? '#8ba8cc' : '#edf2f7',
          isDark ? '#0f1624' : '#94a3b8',
          isDark ? 1.1 : 1.3,
        ]}
      />

      {/* Primary Warm Key Light */}
      <directionalLight
        position={[76, 98, 62]}
        intensity={isDark ? 2.5 : 2.65}
        color={isEmergency ? '#ffcbd1' : isDark ? '#fcecd2' : '#fff6e6'}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-80}
        shadow-camera-right={80}
        shadow-camera-top={80}
        shadow-camera-bottom={-80}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
      />

      {/* Rim Backlight sculpting exterior titanium ribs */}
      <directionalLight
        position={[-78, 48, -68]}
        intensity={isDark ? 1.25 : 0.85}
        color={isEmergency ? '#f2545b' : '#2ce0e8'}
      />

      {/* Warm-Amber Accent Graze */}
      <directionalLight
        position={[20, 28, -82]}
        intensity={isDark ? 0.55 : 0.35}
        color={isEmergency ? '#f2545b' : '#f5a623'}
      />

      {/* Interior Pitch Floodlight Pool */}
      <pointLight
        position={[0, 34, 0]}
        intensity={isDark ? 1400 : 480}
        distance={145}
        decay={2}
        color={isEmergency ? '#fca5a5' : '#fef5e4'}
      />
    </>
  );
}

export function StadiumScene() {
  const webglError = useScrollStore((s) => s.webglError);
  const setWebglError = useScrollStore((s) => s.setWebglError);
  const [supported] = useState<boolean>(() => (typeof window !== 'undefined' ? hasWebGL() : false));
  const [softGl] = useState<boolean>(() => (typeof window !== 'undefined' ? detectSoftwareGl() : false));

  if (!supported || webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center p-6">
        <StadiumFallback2D reason={webglError || 'WebGL is unavailable on this device.'} />
      </div>
    );
  }

  return (
    <div className="w-full h-full relative" aria-label="Interactive 3D Stadium Digital Twin">
      <Canvas
        shadows={!softGl}
        dpr={softGl ? 1 : [1, 1.8]}
        camera={{ position: [64, 48, 102], fov: 37, near: 0.5, far: 600 }}
        gl={{
          antialias: !softGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.1,
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          const canvas = gl.domElement;
          canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setWebglError('WebGL rendering context was lost. Switched to 2D Digital Twin.');
          });
          canvas.addEventListener('webglcontextrestored', () => {
            setWebglError(null);
          });
        }}
      >
        <StudioEnvironmentAndLighting />
        <ScrollCameraRig />
        <ExteriorBowl />
        <StadiumBowl />
        <ConcourseLayer />
        <EntryGatesLayer />
        <DataOverlayLayer />
      </Canvas>
    </div>
  );
}
