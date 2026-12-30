/**
 * CrowdSense AI domain contracts mapped directly to the existing
 * DataSimulator (src/simulation/simulator.js) and Routing (src/components/Routing.js).
 */

export type AlertSeverity = 'low' | 'medium' | 'critical' | 'resolved';
export type StadiumMode = 'normal' | 'peak' | 'emergency';
export type SimulationStatus = 'idle' | 'running' | 'paused';
export type ZoneType = 'gate' | 'stand' | 'facility';

export interface ZoneSnapshot {
  id: string;
  name: string;
  type: ZoneType;
  density: number; // 0.0 - 1.0
  x: number; // SVG 2D coordinate (0..1000) or simulator coordinate
  y: number;
  blocked: boolean;
}

export interface HeatmapPoint {
  id: string;
  zoneId: string;
  zoneName: string;
  x: number; // 3D world X
  y: number; // 3D world Y
  z: number; // 3D world Z
  density: number; // 0.0 - 1.0
  blocked: boolean;
}

export interface RouteWaypoint {
  nodeId: string;
  x: number;
  y: number;
  z: number;
}

export interface PathfindingRoute {
  id: string;
  zoneId: string;
  waypoints: RouteWaypoint[];
  congestion: number; // 0.0 - 1.0
  status: 'clear' | 'congested' | 'blocked';
}

export interface CrowdAlert {
  id: string;
  zoneId: string;
  severity: AlertSeverity;
  message: string;
  timestamp: number;
  acknowledged: boolean;
}

export interface CrowdState {
  zones: ZoneSnapshot[];
  heatmap: HeatmapPoint[];
  routes: PathfindingRoute[];
  alerts: CrowdAlert[];
  selectedZoneId: string | null;
  mode: StadiumMode;
  status: SimulationStatus;
  attendance: number;
  capacity: number;
  isSimulated: boolean;
}
