import { calculateDijkstraPath } from './dijkstra.js';
import { CongestionPredictor } from '../ai/predictor.js';

export type RouteProfile = 'fastest' | 'least_crowded' | 'accessible';
export type SeatTier = 'Lower' | 'Mid' | 'Upper';
export type DepartureOffsetMin = 0 | 5 | 10 | 15 | 20;
export type DestinationId = 'gate_a' | 'gate_b' | 'food_court' | 'restroom_north' | 'merch_a';
export type WaypointId = 'food_court' | 'restroom_north' | 'merch_a';

export const DEPARTURE_OFFSETS: readonly DepartureOffsetMin[] = [0, 5, 10, 15, 20];

export interface SeatSelection {
  venueId: string;
  sectionId: string;
  tier: SeatTier;
  row: string;
  seat: number;
  entryNodeId: string;
  rowIndex?: number;
  aisleDistanceSeats?: number;
  groupSize?: number;
  wheelchairCompanion?: boolean;
}

export interface SeatEgressBreakdown {
  rowIndex: number;
  aisleDistanceSeats: number;
  tierPenaltySec: number;
  aisleWalkSec: number;
  groupBottleneckSec: number;
  totalSeatEgressSec: number;
  effectiveWalkSpeedMps: number;
  summary: string;
}

export interface GateLoadRecommendation {
  gateId: 'gate_a' | 'gate_b';
  label: string;
  densityPct: number;
  headroomPct: number;
  capacity: number;
  effectiveLoadPct: number;
  sharePct: number;
  blocked: boolean;
}

export interface GraphNode {
  id: string;
  label: string;
  x: number; // 1000x600 CAD coordinate space
  y: number;
  pos3d: [number, number, number];
  kind: 'vomitory' | 'hub' | 'facility' | 'gate';
  zoneId?: string;
}

export interface GraphEdgeMeta {
  from: string;
  to: string;
  distMeters: number;
  stepFree: boolean;
  label: string;
  zoneId?: string;
}

export interface RouteSegment {
  from: string;
  to: string;
  label: string;
  distMeters: number;
  walkSec: number;
  queueSec: number;
  densityPct: number;
  stepFree: boolean;
  cumulativeSec: number;
  arrivalMin?: number;
  leg: 'main' | 'to_waypoint' | 'from_waypoint';
}

export interface PlannedRoute {
  profile: RouteProfile;
  originNodeId: string;
  destinationId: DestinationId;
  destinationNodeId: string;
  waypointId: WaypointId | null;
  pathIds: string[];
  segments: RouteSegment[];
  totalDistMeters: number;
  totalSec: number;
  etaMin: number;
  seatEgressSec?: number;
  seatEgressLabel?: string;
  groupSize?: number;
  wheelchairCompanion?: boolean;
  peakDensityPct: number;
  avgDensityPct: number;
  queueSec: number;
  stepFree: boolean;
  entersBlocked: boolean;
  emergencyRerouted: boolean;
  cost: number;
  calcTimeMs: number;
  explanation: string;
}

export interface DepartureWindow {
  offsetMin: DepartureOffsetMin;
  etaSec: number;
  etaMin: number;
  peakDensityPct: number;
  avgDensityPct: number;
  timeSavedSec: number;
  score: number;
  isBest: boolean;
  isForecast: boolean;
  pathChangedFromNow?: boolean;
  timeDependent?: boolean;
  route: PlannedRoute | null;
}

export interface ZoneSnapshot {
  id: string;
  name: string;
  density: number;
}

export interface WaitTimeSnapshot {
  id: string;
  name: string;
  time: number;
}

export const DESTINATIONS: ReadonlyArray<{ id: DestinationId; label: string; nodeId: string; waitId?: string }> = [
  { id: 'gate_a', label: 'Gate A (West Exit)', nodeId: 'NODE_GATE_A' },
  { id: 'gate_b', label: 'Gate B (East Exit)', nodeId: 'NODE_GATE_B' },
  { id: 'food_court', label: 'Food Court', nodeId: 'NODE_FOOD_COURT', waitId: 'food' },
  { id: 'restroom_north', label: 'Restroom North', nodeId: 'NODE_RESTROOM_N', waitId: 'rest' },
  { id: 'merch_a', label: 'Merch Tent A', nodeId: 'NODE_MERCH_A', waitId: 'merch' },
];

export const WAYPOINTS: ReadonlyArray<{ id: WaypointId; label: string; nodeId: string; waitId: string }> = [
  { id: 'food_court', label: 'Food Court', nodeId: 'NODE_FOOD_COURT', waitId: 'food' },
  { id: 'restroom_north', label: 'Restroom North', nodeId: 'NODE_RESTROOM_N', waitId: 'rest' },
  { id: 'merch_a', label: 'Merch Tent A', nodeId: 'NODE_MERCH_A', waitId: 'merch' },
];

export const SEAT_PRESETS: ReadonlyArray<Omit<SeatSelection, 'venueId'> & { label: string }> = [
  { label: 'Sec 101 · Lower · G14', sectionId: 'section_101', tier: 'Lower', row: 'G', seat: 14, entryNodeId: 'NODE_SEC_101', rowIndex: 6, aisleDistanceSeats: 2 },
  { label: 'Sec 205 · Mid · D22', sectionId: 'section_205', tier: 'Mid', row: 'D', seat: 22, entryNodeId: 'NODE_SEC_205', rowIndex: 3, aisleDistanceSeats: 2 },
  { label: 'Sec 104 · Upper · K08', sectionId: 'section_104', tier: 'Upper', row: 'K', seat: 8, entryNodeId: 'NODE_SEC_104', rowIndex: 10, aisleDistanceSeats: 5 },
  { label: 'Sec 202 · Lower · B04', sectionId: 'section_202', tier: 'Lower', row: 'B', seat: 4, entryNodeId: 'NODE_SEC_202', rowIndex: 1, aisleDistanceSeats: 3 },
];

export const STADIUM_GRAPH_NODES: Record<string, GraphNode> = {
  // Seating vomitories
  NODE_SEC_101: {
    id: 'NODE_SEC_101',
    label: 'Sec 101 Vomitory',
    x: 500,
    y: 122,
    pos3d: [0, 7.6, -30.5],
    kind: 'vomitory',
    zoneId: 'section_101',
  },
  NODE_SEC_205: {
    id: 'NODE_SEC_205',
    label: 'Sec 205 Vomitory',
    x: 500,
    y: 478,
    pos3d: [0, 7.6, 30.5],
    kind: 'vomitory',
    zoneId: 'section_205',
  },
  NODE_SEC_104: {
    id: 'NODE_SEC_104',
    label: 'Sec 104 NE Stand',
    x: 682,
    y: 162,
    pos3d: [31, 9.2, -23],
    kind: 'vomitory',
    zoneId: 'section_101',
  },
  NODE_SEC_202: {
    id: 'NODE_SEC_202',
    label: 'Sec 202 SW Stand',
    x: 318,
    y: 438,
    pos3d: [-31, 6.8, 23],
    kind: 'vomitory',
    zoneId: 'section_205',
  },

  // Concourse hubs
  NODE_CONCOURSE_N: {
    id: 'NODE_CONCOURSE_N',
    label: 'North Concourse Hub',
    x: 500,
    y: 80,
    pos3d: [0, 2.2, -39],
    kind: 'hub',
    zoneId: 'section_101',
  },
  NODE_CONCOURSE_S: {
    id: 'NODE_CONCOURSE_S',
    label: 'South Concourse Hub',
    x: 500,
    y: 520,
    pos3d: [0, 2.2, 39],
    kind: 'hub',
    zoneId: 'section_205',
  },
  NODE_CONCOURSE_W: {
    id: 'NODE_CONCOURSE_W',
    label: 'West Plaza Hub',
    x: 196,
    y: 300,
    pos3d: [-45, 1.8, 0],
    kind: 'hub',
    zoneId: 'gate_a',
  },
  NODE_CONCOURSE_E: {
    id: 'NODE_CONCOURSE_E',
    label: 'East Plaza Hub',
    x: 804,
    y: 300,
    pos3d: [45, 1.8, 0],
    kind: 'hub',
    zoneId: 'gate_b',
  },

  // Facilities
  NODE_FOOD_COURT: {
    id: 'NODE_FOOD_COURT',
    label: 'Food Court',
    x: 742,
    y: 468,
    pos3d: [34, 2.0, 25.5],
    kind: 'facility',
    zoneId: 'food_court',
  },
  NODE_RESTROOM_N: {
    id: 'NODE_RESTROOM_N',
    label: 'Restroom North',
    x: 258,
    y: 132,
    pos3d: [-34, 2.0, -25.5],
    kind: 'facility',
    zoneId: 'restroom_north',
  },
  NODE_MERCH_A: {
    id: 'NODE_MERCH_A',
    label: 'Merch Tent A',
    x: 742,
    y: 132,
    pos3d: [34, 2.0, -25.5],
    kind: 'facility',
    zoneId: 'gate_b',
  },

  // Gates
  NODE_GATE_A: {
    id: 'NODE_GATE_A',
    label: 'Gate A (West)',
    x: 120,
    y: 300,
    pos3d: [-56.5, 1.2, 0],
    kind: 'gate',
    zoneId: 'gate_a',
  },
  NODE_GATE_B: {
    id: 'NODE_GATE_B',
    label: 'Gate B (East)',
    x: 880,
    y: 300,
    pos3d: [56.5, 1.2, 0],
    kind: 'gate',
    zoneId: 'gate_b',
  },
};

/**
 * Undirected physical stadium circulation edges.
 * Intentionally mixes direct stair/escalator shortcuts (stepFree: false)
 * and slightly longer step-free ramp/lift routes (stepFree: true)
 * so the Accessible profile produces genuinely distinct optimal routes.
 */
export const STADIUM_GRAPH_EDGES: GraphEdgeMeta[] = [
  // Section 101 vomitory connections
  { from: 'NODE_SEC_101', to: 'NODE_CONCOURSE_N', distMeters: 26, stepFree: true, label: 'Sec 101 Lift Gallery', zoneId: 'section_101' },
  { from: 'NODE_SEC_101', to: 'NODE_RESTROOM_N', distMeters: 44, stepFree: false, label: 'NW Express Stairs', zoneId: 'restroom_north' },
  { from: 'NODE_SEC_101', to: 'NODE_SEC_104', distMeters: 36, stepFree: false, label: 'North Bowl Aisle', zoneId: 'section_101' },

  // Section 205 vomitory connections
  { from: 'NODE_SEC_205', to: 'NODE_CONCOURSE_S', distMeters: 26, stepFree: true, label: 'Sec 205 Lift Gallery', zoneId: 'section_205' },
  { from: 'NODE_SEC_205', to: 'NODE_FOOD_COURT', distMeters: 52, stepFree: false, label: 'SE Express Stairs', zoneId: 'food_court' },
  { from: 'NODE_SEC_205', to: 'NODE_SEC_202', distMeters: 38, stepFree: false, label: 'South Bowl Aisle', zoneId: 'section_205' },

  // Section 104 / 202 side stand vomitories
  { from: 'NODE_SEC_104', to: 'NODE_MERCH_A', distMeters: 28, stepFree: true, label: 'NE Ramp Connector', zoneId: 'gate_b' },
  { from: 'NODE_SEC_104', to: 'NODE_CONCOURSE_N', distMeters: 48, stepFree: true, label: 'North Upper Promenade', zoneId: 'section_101' },
  { from: 'NODE_SEC_202', to: 'NODE_CONCOURSE_W', distMeters: 54, stepFree: true, label: 'SW Accessible Ramp', zoneId: 'gate_a' },
  { from: 'NODE_SEC_202', to: 'NODE_CONCOURSE_S', distMeters: 46, stepFree: true, label: 'South Promenade Walk', zoneId: 'section_205' },

  // North concourse ring
  { from: 'NODE_CONCOURSE_N', to: 'NODE_RESTROOM_N', distMeters: 58, stepFree: true, label: 'NW Step-Free Arcade', zoneId: 'restroom_north' },
  { from: 'NODE_CONCOURSE_N', to: 'NODE_MERCH_A', distMeters: 58, stepFree: true, label: 'NE Step-Free Arcade', zoneId: 'gate_b' },

  // South concourse ring
  { from: 'NODE_CONCOURSE_S', to: 'NODE_FOOD_COURT', distMeters: 62, stepFree: true, label: 'SE Step-Free Arcade', zoneId: 'food_court' },
  { from: 'NODE_CONCOURSE_S', to: 'NODE_CONCOURSE_W', distMeters: 94, stepFree: true, label: 'SW Concourse Boulevard', zoneId: 'gate_a' },

  // East/West hub connections to facilities
  { from: 'NODE_RESTROOM_N', to: 'NODE_CONCOURSE_W', distMeters: 52, stepFree: true, label: 'West North-Wing Corridor', zoneId: 'restroom_north' },
  { from: 'NODE_MERCH_A', to: 'NODE_CONCOURSE_E', distMeters: 52, stepFree: true, label: 'East North-Wing Corridor', zoneId: 'gate_b' },
  { from: 'NODE_FOOD_COURT', to: 'NODE_CONCOURSE_E', distMeters: 54, stepFree: true, label: 'East South-Wing Corridor', zoneId: 'food_court' },

  // Direct express stairs bypassing hubs (faster but NOT step-free)
  { from: 'NODE_CONCOURSE_N', to: 'NODE_GATE_A', distMeters: 86, stepFree: false, label: 'North-West Express Stairs', zoneId: 'gate_a' },
  { from: 'NODE_CONCOURSE_S', to: 'NODE_GATE_B', distMeters: 86, stepFree: false, label: 'South-East Express Stairs', zoneId: 'gate_b' },

  // Gate approaches (all step-free)
  { from: 'NODE_CONCOURSE_W', to: 'NODE_GATE_A', distMeters: 22, stepFree: true, label: 'Gate A Turnstile Plaza', zoneId: 'gate_a' },
  { from: 'NODE_CONCOURSE_E', to: 'NODE_GATE_B', distMeters: 22, stepFree: true, label: 'Gate B Turnstile Plaza', zoneId: 'gate_b' },
];

const EDGE_LOOKUP = new Map<string, GraphEdgeMeta>();
for (const e of STADIUM_GRAPH_EDGES) {
  EDGE_LOOKUP.set(`${e.from}|${e.to}`, e);
  EDGE_LOOKUP.set(`${e.to}|${e.from}`, e);
}

const ZONE_TO_ENTRY_NODE: Record<string, string> = {
  section_101: 'NODE_SEC_101',
  section_205: 'NODE_SEC_205',
  restroom_north: 'NODE_SEC_101',
  food_court: 'NODE_SEC_205',
  gate_a: 'NODE_SEC_202',
  gate_b: 'NODE_SEC_104',
};

const ZONE_TO_BLOCKED_NODE: Record<string, string> = {
  food_court: 'NODE_FOOD_COURT',
  restroom_north: 'NODE_RESTROOM_N',
  section_101: 'NODE_SEC_101',
  section_205: 'NODE_SEC_205',
  gate_a: 'NODE_GATE_A',
  gate_b: 'NODE_GATE_B',
};

export function mapSectionToEntryNode(sectionId: string): string {
  return ZONE_TO_ENTRY_NODE[sectionId] || (STADIUM_GRAPH_NODES[`NODE_${sectionId.toUpperCase()}`] ? `NODE_${sectionId.toUpperCase()}` : 'NODE_SEC_101');
}

export function rowLetterToIndex(row: string): number {
  const clean = String(row || 'G').trim().toUpperCase();
  const code = clean.charCodeAt(0);
  if (code >= 65 && code <= 90) return code - 65;
  const num = parseInt(clean, 10);
  if (Number.isFinite(num) && num >= 1) return Math.min(25, num - 1);
  return 6;
}

export function computeAisleDistance(seatNumber: number): number {
  const s = Math.max(1, Math.min(30, Math.round(Number(seatNumber) || 14)));
  // Stadium rows assumed 24 seats wide with aisles at 1, 12/13, and 24
  const dLeft = Math.abs(s - 1);
  const dMid = Math.min(Math.abs(s - 12), Math.abs(s - 13));
  const dRight = Math.abs(24 - s);
  return Math.max(0, Math.min(dLeft, dMid, dRight));
}

export function computeSeatEgressMeta(
  seat: Pick<SeatSelection, 'tier' | 'row' | 'seat' | 'rowIndex' | 'aisleDistanceSeats' | 'groupSize' | 'wheelchairCompanion'>,
  stepFreeOnly = false
): SeatEgressBreakdown {
  const rowIndex = typeof seat.rowIndex === 'number' ? seat.rowIndex : rowLetterToIndex(seat.row);
  const aisleDistanceSeats =
    typeof seat.aisleDistanceSeats === 'number' ? seat.aisleDistanceSeats : computeAisleDistance(seat.seat);
  const groupSize = Math.max(1, Math.min(8, Math.round(Number(seat.groupSize) || 1)));
  const accessible = Boolean(seat.wheelchairCompanion) || Boolean(stepFreeOnly);

  // Vomitory / stair / lift bottleneck seconds: Upper deck takes noticeably longer than Lower Bowl
  const baseTierPenalty = seat.tier === 'Upper' ? 46 : seat.tier === 'Mid' ? 24 : 8;
  const rowStepPenalty = Math.min(30, rowIndex * (seat.tier === 'Upper' ? 2.4 : 1.5));
  const liftQueuePenalty = accessible && seat.tier !== 'Lower' ? 22 : 0;
  const tierPenaltySec = Math.round(baseTierPenalty + rowStepPenalty + liftQueuePenalty);

  // Time to squeeze past row neighbors to nearest aisle
  const aisleWalkSec = Math.round(aisleDistanceSeats * 1.6);

  // Group coordination bottleneck when moving together through aisles & vomitory
  const groupBottleneckSec = groupSize > 1 ? Math.round((groupSize - 1) * (accessible ? 6.5 : 4.2)) : 0;

  // Effective walking speed (m/s)
  const baseSpeed = accessible ? 1.02 : 1.35;
  const effectiveWalkSpeedMps = Number(
    Math.max(0.78, baseSpeed - (groupSize - 1) * 0.045 - (seat.wheelchairCompanion ? 0.06 : 0)).toFixed(2)
  );

  const totalSeatEgressSec = tierPenaltySec + aisleWalkSec + groupBottleneckSec;
  const summaryParts = [
    `${seat.tier} row ${seat.row}`,
    `${aisleDistanceSeats} seats to aisle`,
    groupSize > 1 ? `group of ${groupSize}` : null,
    seat.wheelchairCompanion ? 'wheelchair companion' : null,
  ].filter(Boolean);

  return {
    rowIndex,
    aisleDistanceSeats,
    tierPenaltySec,
    aisleWalkSec,
    groupBottleneckSec,
    totalSeatEgressSec,
    effectiveWalkSpeedMps,
    summary: `${summaryParts.join(' · ')} (+${totalSeatEgressSec}s egress)`,
  };
}

export function buildSeatFromSector(
  venueId: string,
  sectionId: string,
  tier: SeatTier = 'Lower',
  row = 'G',
  seat = 14,
  extras?: { groupSize?: number; wheelchairCompanion?: boolean }
): SeatSelection {
  return {
    venueId,
    sectionId,
    tier,
    row,
    seat,
    entryNodeId: mapSectionToEntryNode(sectionId),
    rowIndex: rowLetterToIndex(row),
    aisleDistanceSeats: computeAisleDistance(seat),
    groupSize: extras?.groupSize ?? 1,
    wheelchairCompanion: Boolean(extras?.wheelchairCompanion),
  };
}

/**
 * Capacity-aware multi-gate load balancing split recommendation.
 * Returns recommended traffic share summing to 100% across open exit gates.
 */
export function computeGateLoadBalance(
  zones: ZoneSnapshot[],
  gateCaps: { gate_a?: number; gate_b?: number } = {},
  blockedZones: string[] = []
): GateLoadRecommendation[] {
  const blocked = new Set(blockedZones);
  const defs: Array<{ gateId: 'gate_a' | 'gate_b'; label: string; defaultCap: number }> = [
    { gateId: 'gate_a', label: 'Gate A (West)', defaultCap: 3000 },
    { gateId: 'gate_b', label: 'Gate B (East)', defaultCap: 3000 },
  ];

  const rows = defs.map((d) => {
    const z = zones.find((item) => item.id === d.gateId);
    const density01 = Math.max(0, Math.min(1, z?.density ?? 0.3));
    const densityPct = Math.round(density01 * 100);
    const headroomPct = Math.max(0, 100 - densityPct);
    const capacity = Math.max(200, Math.round(gateCaps[d.gateId] ?? d.defaultCap));
    const isBlocked = blocked.has(d.gateId);
    const weight = isBlocked ? 0 : Math.max(1, headroomPct * headroomPct * (capacity / 3000));
    return { ...d, densityPct, headroomPct, capacity, isBlocked, weight };
  });

  const totalWeight = rows.reduce((s, r) => s + r.weight, 0);
  const rawShares = rows.map((r) => (totalWeight > 0 ? Math.round((r.weight / totalWeight) * 100) : 0));

  // Normalize rounding drift so open gates sum cleanly to 100%
  if (totalWeight > 0) {
    const diff = 100 - rawShares.reduce((a, b) => a + b, 0);
    const bestIdx = rows.findIndex((r) => !r.isBlocked && r.weight === Math.max(...rows.map((x) => x.weight)));
    if (bestIdx >= 0) rawShares[bestIdx] = Math.max(0, rawShares[bestIdx] + diff);
  }

  return rows.map((r, idx) => ({
    gateId: r.gateId,
    label: r.label,
    densityPct: r.densityPct,
    headroomPct: r.headroomPct,
    capacity: r.capacity,
    effectiveLoadPct: r.isBlocked ? 100 : r.densityPct,
    sharePct: rawShares[idx],
    blocked: r.isBlocked,
  }));
}

/**
 * Extracts unique stadium zone IDs traversed by a planned route (for closed-loop follow-through sim).
 */
export function getRouteZoneIds(route: PlannedRoute | null): string[] {
  if (!route) return [];
  const zones = new Set<string>();
  for (const seg of route.segments) {
    const meta = EDGE_LOOKUP.get(`${seg.from}|${seg.to}`);
    const zId = meta?.zoneId || STADIUM_GRAPH_NODES[seg.to]?.zoneId;
    if (zId) zones.add(zId);
  }
  return Array.from(zones);
}

export function destinationIdToNodeId(destId: DestinationId): string {
  return DESTINATIONS.find((d) => d.id === destId)?.nodeId || 'NODE_GATE_A';
}

export function waypointIdToNodeId(wpId: WaypointId): string {
  return WAYPOINTS.find((w) => w.id === wpId)?.nodeId || 'NODE_FOOD_COURT';
}

function getFacilityQueueSec(nodeId: string, waitTimes: WaitTimeSnapshot[]): number {
  const dest = DESTINATIONS.find((d) => d.nodeId === nodeId);
  if (!dest?.waitId) return 0;
  const item = waitTimes.find((w) => w.id === dest.waitId);
  return item ? Math.max(0, Math.round(item.time * 60)) : 0;
}

export function getBlockedGraphNodes(blockedZones: string[]): Set<string> {
  const set = new Set<string>();
  for (const zId of blockedZones) {
    if (ZONE_TO_BLOCKED_NODE[zId]) set.add(ZONE_TO_BLOCKED_NODE[zId]);
    if (STADIUM_GRAPH_NODES[zId]) set.add(zId);
  }
  return set;
}

/**
 * Strictly non-negative seat-graph edge weight:
 *   walkSec = distMeters / walkSpeedMps
 *   crowdPenalty = densityPct >= 75 ? 999999 : (densityPct / 50)^2 * 45
 *   accessiblePenalty = (stepFreeOnly && !edge.stepFree) ? 500000 : 0
 *   emergencyBlock = (emergencyMode && blockedNodes.has(to)) ? 999999 : 0
 */
export function computeSeatEdgeWeight(
  from: string,
  to: string,
  opts: {
    profile: RouteProfile;
    stepFreeOnly: boolean;
    emergencyMode: boolean;
    blockedNodes: Set<string>;
    densityByZone: Map<string, number>;
    includeQueueForNode?: string | null;
    waitTimes?: WaitTimeSnapshot[];
    walkSpeedMps?: number;
    arrivalMin?: number;
    densityAtTime?: (zoneId: string, tMin: number) => number;
  }
): number {
  const edge = EDGE_LOOKUP.get(`${from}|${to}`);
  if (!edge) return 999999;

  const targetNode = STADIUM_GRAPH_NODES[to];
  const zoneId = edge.zoneId || targetNode?.zoneId;
  const density01 = zoneId
    ? opts.densityAtTime && typeof opts.arrivalMin === 'number'
      ? opts.densityAtTime(zoneId, opts.arrivalMin)
      : opts.densityByZone.get(zoneId) ?? 0.45
    : 0.45;
  const densityPct = Math.max(0, Math.min(100, density01 * 100));

  const walkSpeedMps =
    opts.walkSpeedMps ?? (opts.profile === 'accessible' || opts.stepFreeOnly ? 1.05 : 1.35);
  const walkSec = edge.distMeters / walkSpeedMps;

  const crowdFactor = opts.profile === 'least_crowded' ? 1.85 : opts.profile === 'fastest' ? 0.55 : 1.0;
  const crowdPenalty = densityPct >= 75 ? 999999 : Math.pow(densityPct / 50, 2) * 45 * crowdFactor;

  const requiresStepFree = opts.stepFreeOnly || opts.profile === 'accessible';
  const accessiblePenalty = requiresStepFree && !edge.stepFree ? 500000 : 0;

  const emergencyBlock = opts.emergencyMode && opts.blockedNodes.has(to) ? 999999 : 0;

  const queueSec =
    opts.includeQueueForNode === to && opts.waitTimes
      ? getFacilityQueueSec(to, opts.waitTimes)
      : 0;

  return Math.max(0, walkSec + crowdPenalty + accessiblePenalty + emergencyBlock + queueSec);
}

/**
 * Exact non-negative Time-Dependent Dijkstra solver.
 * Evaluates edge densities at the predicted arrival minute `t = offsetMin + elapsedSec / 60`.
 */
function solveTimeDependentPath(
  startNodeId: string,
  endNodeId: string,
  opts: {
    profile: RouteProfile;
    stepFreeOnly: boolean;
    emergencyMode: boolean;
    blockedNodes: Set<string>;
    densityByZone: Map<string, number>;
    waitTimes: WaitTimeSnapshot[];
    includeEndQueue: boolean;
    walkSpeedMps: number;
    departureOffsetMin: number;
    initialElapsedSec: number;
    densityAtTime: (zoneId: string, tMin: number) => number;
  }
): string[] {
  if (!STADIUM_GRAPH_NODES[startNodeId] || !STADIUM_GRAPH_NODES[endNodeId]) return [];
  if (startNodeId === endNodeId) return [startNodeId];

  const adjacency = new Map<string, string[]>();
  for (const e of STADIUM_GRAPH_EDGES) {
    if (!adjacency.has(e.from)) adjacency.set(e.from, []);
    if (!adjacency.has(e.to)) adjacency.set(e.to, []);
    adjacency.get(e.from)!.push(e.to);
    adjacency.get(e.to)!.push(e.from);
  }

  const dist = new Map<string, number>();
  const arrivalSec = new Map<string, number>();
  const prev = new Map<string, string>();
  const visited = new Set<string>();

  for (const id of Object.keys(STADIUM_GRAPH_NODES)) {
    dist.set(id, Infinity);
    arrivalSec.set(id, Infinity);
  }
  dist.set(startNodeId, 0);
  arrivalSec.set(startNodeId, opts.initialElapsedSec);

  while (visited.size < Object.keys(STADIUM_GRAPH_NODES).length) {
    let curr: string | null = null;
    let bestD = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < bestD) {
        bestD = d;
        curr = id;
      }
    }
    if (!curr || curr === endNodeId || bestD === Infinity) break;
    visited.add(curr);

    const currElapsed = arrivalSec.get(curr) ?? opts.initialElapsedSec;
    const tMin = opts.departureOffsetMin + currElapsed / 60;

    for (const next of adjacency.get(curr) || []) {
      if (visited.has(next)) continue;
      const edge = EDGE_LOOKUP.get(`${curr}|${next}`);
      if (!edge) continue;
      const weight = computeSeatEdgeWeight(curr, next, {
        profile: opts.profile,
        stepFreeOnly: opts.stepFreeOnly,
        emergencyMode: opts.emergencyMode,
        blockedNodes: opts.blockedNodes,
        densityByZone: opts.densityByZone,
        includeQueueForNode: opts.includeEndQueue ? endNodeId : null,
        waitTimes: opts.waitTimes,
        walkSpeedMps: opts.walkSpeedMps,
        arrivalMin: tMin,
        densityAtTime: opts.densityAtTime,
      });
      const candidate = bestD + weight;
      if (candidate < (dist.get(next) ?? Infinity)) {
        dist.set(next, candidate);
        prev.set(next, curr);
        const stepSec = edge.distMeters / opts.walkSpeedMps;
        arrivalSec.set(next, currElapsed + stepSec);
      }
    }
  }

  if (!prev.has(endNodeId)) return [];
  const path: string[] = [];
  let cursor: string | undefined = endNodeId;
  while (cursor) {
    path.unshift(cursor);
    cursor = prev.get(cursor);
  }
  return path;
}

interface LegBuildResult {
  pathIds: string[];
  segments: RouteSegment[];
  totalDistMeters: number;
  totalSec: number;
  cost: number;
  entersBlocked: boolean;
  allStepFree: boolean;
  peakDensityPct: number;
  weightedDensitySum: number;
}

function solveSingleLeg(
  startNodeId: string,
  endNodeId: string,
  leg: RouteSegment['leg'],
  opts: {
    profile: RouteProfile;
    stepFreeOnly: boolean;
    emergencyMode: boolean;
    blockedNodes: Set<string>;
    densityByZone: Map<string, number>;
    waitTimes: WaitTimeSnapshot[];
    includeEndQueue: boolean;
    cumulativeOffsetSec: number;
    walkSpeedMps?: number;
    departureOffsetMin?: number;
    densityAtTime?: (zoneId: string, tMin: number) => number;
  }
): LegBuildResult | null {
  const walkSpeedMps =
    opts.walkSpeedMps ?? (opts.profile === 'accessible' || opts.stepFreeOnly ? 1.05 : 1.35);
  const offsetMin = opts.departureOffsetMin ?? 0;

  let pathIds: string[];
  if (opts.densityAtTime) {
    pathIds = solveTimeDependentPath(startNodeId, endNodeId, {
      profile: opts.profile,
      stepFreeOnly: opts.stepFreeOnly,
      emergencyMode: opts.emergencyMode,
      blockedNodes: opts.blockedNodes,
      densityByZone: opts.densityByZone,
      waitTimes: opts.waitTimes,
      includeEndQueue: opts.includeEndQueue,
      walkSpeedMps,
      departureOffsetMin: offsetMin,
      initialElapsedSec: opts.cumulativeOffsetSec,
      densityAtTime: opts.densityAtTime,
    });
  } else {
    const edgePairs = STADIUM_GRAPH_EDGES.map((e) => [e.from, e.to] as [string, string]);
    const weightFn = (a: string, b: string) =>
      computeSeatEdgeWeight(a, b, {
        profile: opts.profile,
        stepFreeOnly: opts.stepFreeOnly,
        emergencyMode: opts.emergencyMode,
        blockedNodes: opts.blockedNodes,
        densityByZone: opts.densityByZone,
        includeQueueForNode: opts.includeEndQueue ? endNodeId : null,
        waitTimes: opts.waitTimes,
        walkSpeedMps,
      });
    pathIds = calculateDijkstraPath(startNodeId, endNodeId, STADIUM_GRAPH_NODES, edgePairs, weightFn);
  }

  if (!pathIds || pathIds.length === 0) return null;

  const segments: RouteSegment[] = [];
  let totalDistMeters = 0;
  let totalSec = 0;
  let cost = 0;
  let entersBlocked = false;
  let allStepFree = true;
  let peakDensityPct = 0;
  let weightedDensitySum = 0;
  let runningSec = opts.cumulativeOffsetSec;

  for (let i = 0; i < pathIds.length - 1; i++) {
    const a = pathIds[i];
    const b = pathIds[i + 1];
    const meta = EDGE_LOOKUP.get(`${a}|${b}`);
    if (!meta) continue;
    const arrivalMin = Number((offsetMin + runningSec / 60).toFixed(2));
    const zId = meta.zoneId || STADIUM_GRAPH_NODES[b]?.zoneId;
    const d01 = zId
      ? opts.densityAtTime
        ? opts.densityAtTime(zId, arrivalMin)
        : opts.densityByZone.get(zId) ?? 0.45
      : 0.45;
    const densityPct = Math.round(Math.max(0, Math.min(100, d01 * 100)));
    const walkSec = Math.round(meta.distMeters / walkSpeedMps);
    const isFinalStop = opts.includeEndQueue && i === pathIds.length - 2 && b === endNodeId;
    const queueSec = isFinalStop ? getFacilityQueueSec(endNodeId, opts.waitTimes) : 0;
    const segCost = computeSeatEdgeWeight(a, b, {
      profile: opts.profile,
      stepFreeOnly: opts.stepFreeOnly,
      emergencyMode: opts.emergencyMode,
      blockedNodes: opts.blockedNodes,
      densityByZone: opts.densityByZone,
      includeQueueForNode: isFinalStop ? endNodeId : null,
      waitTimes: opts.waitTimes,
      walkSpeedMps,
      arrivalMin,
      densityAtTime: opts.densityAtTime,
    });

    if (opts.emergencyMode && opts.blockedNodes.has(b)) entersBlocked = true;
    if (!meta.stepFree) allStepFree = false;
    if (densityPct > peakDensityPct) peakDensityPct = densityPct;
    weightedDensitySum += densityPct * meta.distMeters;
    totalDistMeters += meta.distMeters;
    totalSec += walkSec + queueSec;
    runningSec += walkSec + queueSec;
    cost += segCost;

    segments.push({
      from: a,
      to: b,
      label: meta.label,
      distMeters: meta.distMeters,
      walkSec,
      queueSec,
      densityPct,
      stepFree: meta.stepFree,
      cumulativeSec: runningSec,
      arrivalMin,
      leg,
    });
  }

  return {
    pathIds,
    segments,
    totalDistMeters,
    totalSec,
    cost,
    entersBlocked,
    allStepFree,
    peakDensityPct,
    weightedDensitySum,
  };
}

export interface PlanSeatRoutesParams {
  originNodeId: string;
  destinationId: DestinationId;
  waypointId?: WaypointId | null;
  stepFreeOnly?: boolean;
  emergencyMode?: boolean;
  blockedZones?: string[];
  zones: ZoneSnapshot[];
  waitTimes: WaitTimeSnapshot[];
  densityOverride?: Map<string, number>;
  seat?: Pick<SeatSelection, 'tier' | 'row' | 'seat' | 'rowIndex' | 'aisleDistanceSeats' | 'groupSize' | 'wheelchairCompanion'> | null;
  departureOffsetMin?: number;
  densityAtTime?: (zoneId: string, tMin: number) => number;
}

/**
 * Multi-option non-negative Dijkstra seat route planner.
 * Incorporates real seat-level coordinates (tier/row/aisle/group/wheelchair),
 * optional 1-stop waypoint combos, time-dependent forecast edge weights,
 * and automatic emergency exit rerouting.
 */
export function planSeatRoutes(params: PlanSeatRoutesParams): Record<RouteProfile, PlannedRoute | null> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const originNodeId = STADIUM_GRAPH_NODES[params.originNodeId] ? params.originNodeId : 'NODE_SEC_101';
  const emergencyMode = Boolean(params.emergencyMode);
  const blockedNodes = getBlockedGraphNodes(params.blockedZones || []);
  const densityByZone =
    params.densityOverride || new Map(params.zones.map((z) => [z.id, z.density]));
  const departureOffsetMin = params.departureOffsetMin ?? 0;

  const profiles: RouteProfile[] = ['fastest', 'least_crowded', 'accessible'];
  const out: Record<RouteProfile, PlannedRoute | null> = {
    fastest: null,
    least_crowded: null,
    accessible: null,
  };

  for (const profile of profiles) {
    const reqStepFree =
      Boolean(params.stepFreeOnly) ||
      profile === 'accessible' ||
      Boolean(params.seat?.wheelchairCompanion);

    const egress = params.seat
      ? computeSeatEgressMeta(params.seat, reqStepFree)
      : null;
    const walkSpeedMps = egress
      ? egress.effectiveWalkSpeedMps
      : reqStepFree
      ? 1.05
      : 1.35;
    const initialEgressSec = egress ? egress.totalSeatEgressSec : 0;

    let targetDestId: DestinationId = params.destinationId;
    let activeWaypoint: WaypointId | null = emergencyMode ? null : params.waypointId || null;
    let emergencyRerouted = false;

    if (emergencyMode) {
      const gateChoices: Array<{ id: DestinationId; nodeId: string }> = [
        { id: 'gate_a', nodeId: 'NODE_GATE_A' },
        { id: 'gate_b', nodeId: 'NODE_GATE_B' },
      ];
      let bestGate: { id: DestinationId; cost: number } | null = null;
      for (const g of gateChoices) {
        const leg = solveSingleLeg(originNodeId, g.nodeId, 'main', {
          profile,
          stepFreeOnly: reqStepFree,
          emergencyMode: true,
          blockedNodes,
          densityByZone,
          waitTimes: params.waitTimes,
          includeEndQueue: false,
          cumulativeOffsetSec: initialEgressSec,
          walkSpeedMps,
          departureOffsetMin,
          densityAtTime: params.densityAtTime,
        });
        if (leg && (!bestGate || leg.cost < bestGate.cost)) {
          bestGate = { id: g.id, cost: leg.cost };
        }
      }
      if (bestGate) {
        targetDestId = bestGate.id;
        emergencyRerouted = targetDestId !== params.destinationId || Boolean(params.waypointId);
      }
    }

    const destNodeId = destinationIdToNodeId(targetDestId);
    if (activeWaypoint && waypointIdToNodeId(activeWaypoint) === destNodeId) {
      activeWaypoint = null;
    }

    let combined: LegBuildResult | null = null;

    if (activeWaypoint) {
      const wpNodeId = waypointIdToNodeId(activeWaypoint);
      const leg1 = solveSingleLeg(originNodeId, wpNodeId, 'to_waypoint', {
        profile,
        stepFreeOnly: reqStepFree,
        emergencyMode,
        blockedNodes,
        densityByZone,
        waitTimes: params.waitTimes,
        includeEndQueue: true,
        cumulativeOffsetSec: initialEgressSec,
        walkSpeedMps,
        departureOffsetMin,
        densityAtTime: params.densityAtTime,
      });
      const leg2 = leg1
        ? solveSingleLeg(wpNodeId, destNodeId, 'from_waypoint', {
            profile,
            stepFreeOnly: reqStepFree,
            emergencyMode,
            blockedNodes,
            densityByZone,
            waitTimes: params.waitTimes,
            includeEndQueue: true,
            cumulativeOffsetSec: initialEgressSec + leg1.totalSec,
            walkSpeedMps,
            departureOffsetMin,
            densityAtTime: params.densityAtTime,
          })
        : null;

      if (leg1 && leg2) {
        combined = {
          pathIds: [...leg1.pathIds, ...leg2.pathIds.slice(1)],
          segments: [...leg1.segments, ...leg2.segments],
          totalDistMeters: leg1.totalDistMeters + leg2.totalDistMeters,
          totalSec: leg1.totalSec + leg2.totalSec,
          cost: leg1.cost + leg2.cost,
          entersBlocked: leg1.entersBlocked || leg2.entersBlocked,
          allStepFree: leg1.allStepFree && leg2.allStepFree,
          peakDensityPct: Math.max(leg1.peakDensityPct, leg2.peakDensityPct),
          weightedDensitySum: leg1.weightedDensitySum + leg2.weightedDensitySum,
        };
      }
    } else {
      combined = solveSingleLeg(originNodeId, destNodeId, 'main', {
        profile,
        stepFreeOnly: reqStepFree,
        emergencyMode,
        blockedNodes,
        densityByZone,
        waitTimes: params.waitTimes,
        includeEndQueue: !emergencyMode,
        cumulativeOffsetSec: initialEgressSec,
        walkSpeedMps,
        departureOffsetMin,
        densityAtTime: params.densityAtTime,
      });
    }

    if (!combined) continue;

    const totalSecWithEgress = combined.totalSec + initialEgressSec;
    const avgDensityPct =
      combined.totalDistMeters > 0
        ? Math.round(combined.weightedDensitySum / combined.totalDistMeters)
        : 0;
    const queueSec = combined.segments.reduce((s, seg) => s + seg.queueSec, 0);
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

    let explanation = 'Shortest weighted travel time across open stadium walkways.';
    if (emergencyMode) {
      explanation = `EVAC OVERRIDE: Facility stops cleared; routed to clearest open exit (${STADIUM_GRAPH_NODES[destNodeId]?.label}).`;
    } else if (profile === 'accessible') {
      explanation = combined.allStepFree
        ? '100% step-free route using lifts, ramps, and level concourses.'
        : 'Fallback route used — step-free segment unavailable from this origin.';
    } else if (profile === 'least_crowded') {
      explanation = `Prioritizes low-density concourses (peak ${combined.peakDensityPct}%).`;
    } else if (activeWaypoint) {
      explanation = `Includes 1-stop visit via ${STADIUM_GRAPH_NODES[waypointIdToNodeId(activeWaypoint)]?.label} (+${Math.round(queueSec / 60)}m est. queue).`;
    }

    if (egress && (egress.groupBottleneckSec > 0 || params.seat?.wheelchairCompanion)) {
      explanation += ` Includes ${egress.summary}.`;
    }

    out[profile] = {
      profile,
      originNodeId,
      destinationId: targetDestId,
      destinationNodeId: destNodeId,
      waypointId: activeWaypoint,
      pathIds: combined.pathIds,
      segments: combined.segments,
      totalDistMeters: combined.totalDistMeters,
      totalSec: totalSecWithEgress,
      etaMin: Number((totalSecWithEgress / 60).toFixed(1)),
      seatEgressSec: initialEgressSec,
      seatEgressLabel: egress?.summary,
      groupSize: params.seat?.groupSize ?? 1,
      wheelchairCompanion: Boolean(params.seat?.wheelchairCompanion),
      peakDensityPct: combined.peakDensityPct,
      avgDensityPct,
      queueSec,
      stepFree: combined.allStepFree,
      entersBlocked: combined.entersBlocked,
      emergencyRerouted,
      cost: Math.round(combined.cost + initialEgressSec),
      calcTimeMs: Number((t1 - t0).toFixed(2)),
      explanation,
    };
  }

  return out;
}

export interface EvaluateDepartureParams {
  originNodeId: string;
  destinationId: DestinationId;
  waypointId?: WaypointId | null;
  routeProfile: RouteProfile;
  stepFreeOnly?: boolean;
  emergencyMode?: boolean;
  blockedZones?: string[];
  zones: ZoneSnapshot[];
  zoneHistories: Record<string, number[]>;
  waitTimes: WaitTimeSnapshot[];
  offsetsMin?: readonly DepartureOffsetMin[];
  seat?: Pick<SeatSelection, 'tier' | 'row' | 'seat' | 'rowIndex' | 'aisleDistanceSeats' | 'groupSize' | 'wheelchairCompanion'> | null;
}

/**
 * Evaluates departure offsets [0, 5, 10, 15, 20] min using true Time-Dependent Dijkstra:
 * every edge (u -> v) recomputes its congestion weight at exact arrival minute `t = offset + elapsed/60`
 * derived from per-zone WRC forecast slopes.
 */
export function evaluateDepartureWindows(params: EvaluateDepartureParams): DepartureWindow[] {
  const offsets = params.offsetsMin || DEPARTURE_OFFSETS;

  const slopes = new Map<string, number>();
  const baseDensity = new Map<string, number>();
  for (const z of params.zones) {
    baseDensity.set(z.id, z.density);
    const history = params.zoneHistories?.[z.id] || [z.density, z.density, z.density];
    const analysis = CongestionPredictor.getTrendAnalysis(history);
    const baseSlope = Number.isFinite(analysis.trendScore) ? analysis.trendScore : 0;
    slopes.set(z.id, baseSlope);
  }

  const densityAtTime = (zoneId: string, tMin: number): number => {
    const startD = baseDensity.get(zoneId) ?? 0.45;
    if (tMin <= 0 || params.emergencyMode) return startD;
    const slope = slopes.get(zoneId) ?? 0;
    let delta: number;
    if (Math.abs(slope) > 0.002) {
      // Damped WRC projection scaled cleanly over arrival horizon tMin
      const dampedHorizon = tMin * Math.pow(0.96, Math.min(25, tMin));
      delta = slope * dampedHorizon * 1.65;
    } else {
      // Subtle concourse wave when simulator is idle so time-dependent curves remain realistic
      const wave = Math.sin((Math.min(25, tMin) / 20) * Math.PI * 0.85) * (startD > 0.6 ? -0.15 : -0.05);
      delta = wave;
    }
    return Number(Math.max(0.12, Math.min(0.95, startD + delta)).toFixed(3));
  };

  const raw: Array<Omit<DepartureWindow, 'timeSavedSec' | 'isBest' | 'pathChangedFromNow'>> = [];

  for (const offsetMin of offsets) {
    const projectedWaits = params.waitTimes.map((w) => {
      const linkedZone = w.id === 'food' ? 'food_court' : w.id === 'rest' ? 'restroom_north' : 'gate_b';
      const baseD = baseDensity.get(linkedZone) ?? 0.5;
      const projD = densityAtTime(linkedZone, offsetMin);
      const ratio = baseD > 0.05 ? projD / baseD : 1;
      return { ...w, time: Math.max(1, Math.round(w.time * ratio)) };
    });

    const routes = planSeatRoutes({
      originNodeId: params.originNodeId,
      destinationId: params.destinationId,
      waypointId: params.waypointId,
      stepFreeOnly: params.stepFreeOnly,
      emergencyMode: params.emergencyMode,
      blockedZones: params.blockedZones,
      zones: params.zones,
      waitTimes: projectedWaits,
      seat: params.seat,
      departureOffsetMin: offsetMin,
      densityAtTime,
    });

    const route = routes[params.routeProfile] || routes.fastest;
    const etaSec = route ? route.totalSec : 9999;
    const etaMin = route ? route.etaMin : 99;
    const peakDensityPct = route ? route.peakDensityPct : 100;
    const avgDensityPct = route ? route.avgDensityPct : 100;
    const score = etaSec + peakDensityPct * 2.4 + offsetMin * 2.0;

    raw.push({
      offsetMin,
      etaSec,
      etaMin,
      peakDensityPct,
      avgDensityPct,
      score,
      isForecast: offsetMin > 0,
      timeDependent: true,
      route,
    });
  }

  const nowEntry = raw.find((r) => r.offsetMin === 0) || raw[0];
  const nowEta = nowEntry?.etaSec ?? 0;
  const nowPathKey = (nowEntry?.route?.pathIds || []).join('>');

  let bestIdx = 0;
  if (params.emergencyMode) {
    bestIdx = 0;
  } else {
    for (let i = 1; i < raw.length; i++) {
      if (raw[i].score < raw[bestIdx].score) bestIdx = i;
    }
  }

  return raw.map((item, idx) => ({
    ...item,
    timeSavedSec: Math.round(nowEta - item.etaSec),
    pathChangedFromNow: item.offsetMin > 0 && (item.route?.pathIds || []).join('>') !== nowPathKey,
    isBest: idx === bestIdx,
  }));
}
