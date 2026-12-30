import { createRoot, type Root } from 'react-dom/client';
import { Stadium3DView } from './components/Stadium3DView';
import { useCrowdStore } from './stores/crowdStore';

export interface Stadium3DHandle {
  unmount: () => void;
  setRoute: (pathIds: string[], entersBlocked?: boolean) => void;
  clearRoute: () => void;
}

/**
 * Mounts the React Three Fiber 3D Stadium Digital Twin into a host DOM element
 * while keeping all existing CrowdSense AI vanilla JS logic intact.
 */
export function mountStadium3D(
  container: HTMLElement,
  options: {
    onFallbackTo2D?: () => void;
    onInspectZone?: (zoneId: string) => void;
  } = {}
): Stadium3DHandle {
  const disconnect = useCrowdStore.getState().connectSimulator();
  const root: Root = createRoot(container);

  root.render(
    <Stadium3DView
      onFallbackTo2D={options.onFallbackTo2D}
      onInspectZone={options.onInspectZone}
    />
  );

  return {
    unmount() {
      disconnect();
      root.unmount();
    },
    setRoute(pathIds, entersBlocked = false) {
      useCrowdStore.getState().setActiveRoute(pathIds, entersBlocked);
    },
    clearRoute() {
      useCrowdStore.getState().clearRoutes();
    },
  };
}
