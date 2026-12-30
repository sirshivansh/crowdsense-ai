import { create } from 'zustand';
import { simulator } from '../simulation/simulator.js';
import { Routing } from '../components/Routing.js';
import type {
  AlertSeverity,
  CrowdAlert,
  CrowdState,
  HeatmapPoint,
  PathfindingRoute,
  ZoneSnapshot,
} from '../types/crowd';

/**
 * Shared 2D SVG (1000x600) -> 3D Stadium World coordinate converter.
 * Keeps 3D zones, turnstile gates, heatmap points, and Dijkstra routes
 * perfectly aligned with the existing Routing.js graph.
 */
const WORLD_WIDTH = 44; // X: -22 .. +22
const WORLD_DEPTH = 26; // Z: -13 .. +13

const routingRef = new Routing('__headless__');

export function svgToWorld(x: number, y: number, elevation = 0): [number, number, number] {
  const wx = ((x - 500) / 1000) * WORLD_WIDTH;
  const wz = ((y - 300) / 600) * WORLD_DEPTH;
  return [Number(wx.toFixed(2)), elevation, Number(wz.toFixed(2))];
}

function getZoneWorldCoords(zoneId: string, fallbackX: number, fallbackY: number): [number, number, number] {
  const node = routingRef.nodes[zoneId as keyof typeof routingRef.nodes];
  if (node) {
    return svgToWorld(node.x, node.y, 0.9);
  }
  return svgToWorld(fallbackX, fallbackY, 0.9);
}

function mapSimulatorZones(): { zones: ZoneSnapshot[]; heatmap: HeatmapPoint[] } {
  const isEmergency = simulator.mode === 'emergency';
  const zones: ZoneSnapshot[] = simulator.state.zones.map((z) => ({
    id: z.id,
    name: z.name,
    type: (z.type || 'stand') as ZoneSnapshot['type'],
    density: z.density,
    x: z.x,
    y: z.y,
    blocked: isEmergency && simulator.blockedZones.has(z.id),
  }));

  const heatmap: HeatmapPoint[] = [];
  for (const z of zones) {
    const [cx, cy, cz] = getZoneWorldCoords(z.id, z.x, z.y);
    // Core zone centroid
    heatmap.push({
      id: `${z.id}-core`,
      zoneId: z.id,
      zoneName: z.name,
      x: cx,
      y: cy + 0.6,
      z: cz,
      density: z.density,
      blocked: z.blocked,
    });

    // Subtle local cluster points so the shader heatmap feels volumetric & readable
    const offsets: Array<[number, number, number, number]> =
      z.type === 'stand'
        ? [[-5.2, 0.3, 0, 0.92], [-2.6, 0.4, 0, 0.97], [2.6, 0.4, 0, 0.96], [5.2, 0.3, 0, 0.91]]
        : z.type === 'gate'
          ? [[0, 0.25, -2.1, 0.88], [0, 0.25, 2.1, 0.9]]
          : [[-2.0, 0.25, 0, 0.93], [2.0, 0.25, 0, 0.9]];

    offsets.forEach(([ox, oy, oz, scale], i) => {
      heatmap.push({
        id: `${z.id}-p${i}`,
        zoneId: z.id,
        zoneName: z.name,
        x: cx + ox,
        y: cy + oy,
        z: cz + oz,
        density: Math.min(1, z.density * scale),
        blocked: z.blocked,
      });
    });
  }

  return { zones, heatmap };
}

function classifyAlertSeverity(msg: string): AlertSeverity {
  const lower = msg.toLowerCase();
  if (lower.includes('emergency') || lower.includes('critical') || lower.includes('high density')) {
    return 'critical';
  }
  if (lower.includes('peak') || lower.includes('warning') || lower.includes('elevated')) {
    return 'medium';
  }
  return 'low';
}

export interface CrowdStore extends CrowdState {
  selectZone: (zoneId: string | null) => void;
  acknowledgeAlert: (id: string) => void;
  clearAcknowledgedAlerts: () => void;
  setActiveRoute: (pathIds: string[], entersBlocked?: boolean) => void;
  clearRoutes: () => void;
  syncFromSimulator: () => void;
  pushAlert: (message: string) => void;
  connectSimulator: () => () => void;
}

const initialMapped = mapSimulatorZones();
let alertSeq = 0;

export const useCrowdStore = create<CrowdStore>((set, get) => ({
  zones: initialMapped.zones,
  heatmap: initialMapped.heatmap,
  routes: [],
  alerts: [],
  selectedZoneId: null,
  mode: simulator.mode,
  status: simulator.status,
  attendance: simulator.state.attendance,
  capacity: simulator.state.capacity,
  isSimulated: simulator.state.isSimulated,

  selectZone: (zoneId) => set({ selectedZoneId: zoneId }),

  acknowledgeAlert: (id) =>
    set((s) => ({
      alerts: s.alerts.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)),
    })),

  clearAcknowledgedAlerts: () =>
    set((s) => ({
      alerts: s.alerts.filter((a) => !a.acknowledged),
    })),

  setActiveRoute: (pathIds, entersBlocked = false) => {
    if (!Array.isArray(pathIds) || pathIds.length < 2) {
      set({ routes: [] });
      return;
    }

    const waypoints = pathIds
      .map((nodeId) => {
        const node = routingRef.nodes[nodeId as keyof typeof routingRef.nodes];
        if (!node) return null;
        const [x, y, z] = svgToWorld(node.x, node.y, 1.35);
        return { nodeId, x, y, z };
      })
      .filter((w): w is NonNullable<typeof w> => w !== null);

    if (waypoints.length < 2) {
      set({ routes: [] });
      return;
    }

    const zoneDensities = pathIds
      .map((id) => simulator.state.zones.find((z) => z.id === id)?.density)
      .filter((d): d is number => typeof d === 'number');
    const congestion =
      zoneDensities.length > 0
        ? zoneDensities.reduce((sum, d) => sum + d, 0) / zoneDensities.length
        : 0;

    const status: PathfindingRoute['status'] = entersBlocked
      ? 'blocked'
      : congestion >= 0.7
        ? 'congested'
        : 'clear';

    set({
      routes: [
        {
          id: `${pathIds[0]}->${pathIds[pathIds.length - 1]}`,
          zoneId: pathIds[pathIds.length - 1],
          waypoints,
          congestion,
          status,
        },
      ],
    });
  },

  clearRoutes: () => set({ routes: [] }),

  pushAlert: (message) => {
    const matchedZone = simulator.state.zones.find((z) => message.includes(z.name));
    const entry: CrowdAlert = {
      id: `alert-${++alertSeq}`,
      zoneId: matchedZone?.id || 'stadium',
      severity: classifyAlertSeverity(message),
      message,
      timestamp: Date.now(),
      acknowledged: false,
    };
    set((s) => ({
      alerts: [entry, ...s.alerts].slice(0, 12),
    }));
  },

  syncFromSimulator: () => {
    const { zones, heatmap } = mapSimulatorZones();
    set({
      zones,
      heatmap,
      mode: simulator.mode,
      status: simulator.status,
      attendance: simulator.state.attendance,
      capacity: simulator.state.capacity,
      isSimulated: simulator.state.isSimulated,
    });
  },

  connectSimulator: () => {
    const onHeatmap = () => get().syncFromSimulator();
    const onMode = () => get().syncFromSimulator();
    const onStatus = () => {
      if (simulator.status === 'idle' && simulator.state.tickCount === 0) {
        set({ alerts: [], routes: [], selectedZoneId: null });
      }
      get().syncFromSimulator();
    };
    const onAlert = (msg: string) => get().pushAlert(msg);

    simulator.on('update:heatmap', onHeatmap);
    simulator.on('mode:changed', onMode);
    simulator.on('simulation:status', onStatus);
    simulator.on('alert', onAlert);

    get().syncFromSimulator();

    return () => {
      simulator.off('update:heatmap', onHeatmap);
      simulator.off('mode:changed', onMode);
      simulator.off('simulation:status', onStatus);
      simulator.off('alert', onAlert);
    };
  },
}));
