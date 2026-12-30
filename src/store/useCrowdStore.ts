import { create } from 'zustand';
import {
  simulator,
  DATA_SOURCES,
  VENUES,
  SCENARIOS,
  loadPersistedOverrides,
} from '../simulation/simulator.js';
import { Routing } from '../components/Routing.js';
import { CongestionPredictor } from '../ai/predictor.js';
import { Chatbot } from '../components/Chatbot.js';
import { firebaseService, initAuth, onAuthChanged } from '../services/firebaseService.js';
import { routeCache } from '../utils/cache.js';
import {
  DESTINATIONS,
  WAYPOINTS,
  buildSeatFromSector,
  computeGateLoadBalance,
  evaluateDepartureWindows,
  getRouteZoneIds,
  planSeatRoutes,
  type DepartureOffsetMin,
  type DepartureWindow,
  type DestinationId,
  type GateLoadRecommendation,
  type PlannedRoute,
  type RouteProfile,
  type SeatSelection,
  type WaypointId,
} from '../algorithms/seatPlanner';

export type ScenarioId =
  | 'normal'
  | 'ingress'
  | 'halftime'
  | 'peak'
  | 'gate_closure'
  | 'medical_hold'
  | 'emergency';

export type AlertSeverity = 'WATCH' | 'HIGH' | 'CRITICAL';

export interface ZoneState {
  id: string;
  name: string;
  type: 'gate' | 'stand' | 'facility' | string;
  density: number;
  x: number;
  y: number;
}

export interface WaitTimeItem {
  id: string;
  name: string;
  time: number;
}

export interface EventLogEntry {
  id: number;
  timestamp: string;
  category: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface ManagedAlert {
  id: number;
  timestamp: string;
  message: string;
  severity: AlertSeverity;
  zoneId?: string;
  acknowledged: boolean;
  ackedAt?: string | null;
  ackedBy?: string | null;
}

export interface ForecastPoint {
  step: number;
  predictedDensity: number;
  lowerBound: number;
  upperBound: number;
}

export interface PredictionAnalysis {
  isIncreasing: boolean;
  confidence: number;
  message: string;
  trendScore: number;
  forecast: ForecastPoint[];
  source: string;
  engine?: 'local-wrc' | 'vertex' | string;
  generatedAt?: string;
  varianceBandPct?: number;
  driftStatus?: 'stable' | 'rising' | 'volatile' | 'drifting' | string;
  fallbackReason?: string;
}

export interface RouteResult {
  startId: string;
  endId: string;
  pathIds: string[];
  minutes: number;
  cost: number;
  entersBlocked: boolean;
  calcTimeMs: number;
  avoidedCount: number;
  explanation: string;
}

export interface CopilotAction {
  id: string;
  label: string;
  type: 'set_destination' | 'apply_window' | 'toggle_block_zone' | 'enable_step_free' | 'toggle_follow_through' | string;
  value?: unknown;
}

export interface ChatMessage {
  id: number;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  actions?: CopilotAction[];
  citations?: string[];
}

export interface SavedPlan {
  id: string;
  title: string;
  venueId: string;
  mode: string;
  seed: number;
  destinationId: string;
  routeProfile: string;
  note?: string;
  createdAt: string;
  storedIn: 'firestore' | 'local' | string;
}

export interface OperatorNote {
  id: string;
  text: string;
  author: string;
  createdAt: string;
  storedIn: 'firestore' | 'local' | string;
}

export const routingEngine = new Routing('route-layer-headless');
const chatbotEngine = new Chatbot();

let alertCounter = 0;
let chatCounter = 1;
let initialized = false;

interface CrowdStoreState {
  venueId: string;
  venueName: string;
  capacity: number;
  attendance: number;
  zones: ZoneState[];
  waitTimes: WaitTimeItem[];
  historicalDensity: number[];
  zoneHistories: Record<string, number[]>;
  status: 'idle' | 'running' | 'paused';
  mode: ScenarioId;
  simSeed: number;
  dataSource: 'demo_simulator' | 'live_firebase' | 'real_sensors';
  blockedZones: string[];
  eventLog: EventLogEntry[];
  managedAlerts: ManagedAlert[];
  prediction: PredictionAnalysis;
  activeRoute: RouteResult | null;
  selectedZoneId: string | null;

  // Interactive Seat-to-Destination Planner slice
  selectedSeat: SeatSelection | null;
  destinationId: DestinationId;
  waypointId: WaypointId | null;
  routeProfile: RouteProfile;
  departureOffsetMin: DepartureOffsetMin;
  stepFreeOnly: boolean;
  groupSize: number;
  wheelchairCompanion: boolean;
  followThroughEnabled: boolean;
  gateLoadBalance: GateLoadRecommendation[];
  plannedRoutes: Record<RouteProfile, PlannedRoute | null>;
  departureWindows: DepartureWindow[];
  bestDepartureWindow: DepartureWindow | null;

  // Persistence & Ops Admin parity
  savedPlans: SavedPlan[];
  operatorNotes: OperatorNote[];
  firebaseStatus: ReturnType<typeof firebaseService.getStatus>;
  chatMessages: ChatMessage[];
  toastQueue: Array<{ id: number; message: string }>;

  // Actions
  initBridge: () => void;
  startSimulation: () => void;
  pauseSimulation: () => void;
  resetSimulation: () => void;
  setVenue: (venueId: string) => void;
  setScenario: (scenario: ScenarioId) => void;
  setSimSeed: (seed: number) => void;
  toggleEmergency: () => void;
  toggleZoneBlocked: (zoneId: string) => void;
  setDataSource: (sourceId: 'demo_simulator' | 'live_firebase' | 'real_sensors') => void;
  plotRoute: (startId: string, endId: string) => RouteResult | null;
  clearRoute: () => void;
  selectZone: (zoneId: string | null) => void;
  selectSeat: (seat: SeatSelection) => void;
  clearSeat: () => void;
  setDestinationId: (destId: DestinationId) => void;
  setWaypointId: (wpId: WaypointId | null) => void;
  setRouteProfile: (profile: RouteProfile) => void;
  setDepartureOffsetMin: (offset: DepartureOffsetMin) => void;
  setStepFreeOnly: (enabled: boolean) => void;
  setGroupSize: (size: number) => void;
  setWheelchairCompanion: (enabled: boolean) => void;
  setFollowThroughEnabled: (enabled: boolean) => void;
  triggerFollowThroughPulse: () => void;
  recomputeSeatPlan: () => void;
  acknowledgeAlert: (id: number) => void;
  acknowledgeAllAlerts: () => void;
  clearAckedAlerts: () => void;
  exportAlertsJson: () => string;
  exportAlertsCsv: () => string;
  saveCurrentPlan: (title?: string, note?: string) => Promise<SavedPlan>;
  addOperatorNote: (text: string) => Promise<OperatorNote | null>;
  sendChatMessage: (text: string) => void;
  executeCopilotAction: (action: CopilotAction) => void;
  dismissToast: (id: number) => void;
}

function safeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function buildSnapshot() {
  const s = simulator.state;
  const pred = CongestionPredictor.getTrendAnalysis(s.historicalDensity) as PredictionAnalysis;
  const blockedZones = Array.from(simulator.blockedZones);
  const gateLoadBalance = computeGateLoadBalance(s.zones, simulator.gateCapacities, blockedZones);
  return {
    venueId: s.venueId,
    venueName: s.venueName,
    capacity: s.capacity,
    attendance: s.attendance,
    zones: s.zones.map((z) => ({ ...z })),
    waitTimes: s.waitTimes.map((w) => ({ ...w })),
    historicalDensity: [...s.historicalDensity],
    zoneHistories: { ...s.zoneHistories },
    status: simulator.status as 'idle' | 'running' | 'paused',
    mode: simulator.mode as ScenarioId,
    simSeed: simulator.seed,
    dataSource: simulator.dataSource as 'demo_simulator' | 'live_firebase' | 'real_sensors',
    blockedZones,
    gateLoadBalance,
    eventLog: [...simulator.eventLog] as EventLogEntry[],
    prediction: pred,
    firebaseStatus: firebaseService.getStatus(),
  };
}

function computePlanState(opts: {
  selectedSeat: SeatSelection | null;
  destinationId: DestinationId;
  waypointId: WaypointId | null;
  routeProfile: RouteProfile;
  departureOffsetMin: DepartureOffsetMin;
  stepFreeOnly: boolean;
  groupSize: number;
  wheelchairCompanion: boolean;
}) {
  const s = simulator.state;
  const blockedZones = Array.from(simulator.blockedZones);
  const emergencyMode = simulator.mode === 'emergency';

  if (!opts.selectedSeat) {
    return {
      plannedRoutes: { fastest: null, least_crowded: null, accessible: null } as Record<RouteProfile, PlannedRoute | null>,
      departureWindows: [] as DepartureWindow[],
      bestDepartureWindow: null as DepartureWindow | null,
      gateLoadBalance: computeGateLoadBalance(s.zones, simulator.gateCapacities, blockedZones),
    };
  }

  const seatWithExtras: SeatSelection = {
    ...opts.selectedSeat,
    groupSize: opts.groupSize,
    wheelchairCompanion: opts.wheelchairCompanion,
  };

  const departureWindows = evaluateDepartureWindows({
    originNodeId: seatWithExtras.entryNodeId,
    destinationId: opts.destinationId,
    waypointId: opts.waypointId,
    routeProfile: opts.routeProfile,
    stepFreeOnly: opts.stepFreeOnly || opts.wheelchairCompanion,
    emergencyMode,
    blockedZones,
    zones: s.zones,
    zoneHistories: s.zoneHistories as Record<string, number[]>,
    waitTimes: s.waitTimes,
    seat: seatWithExtras,
  });

  const bestDepartureWindow = departureWindows.find((w) => w.isBest) || departureWindows[0] || null;
  const offsetWin = departureWindows.find((w) => w.offsetMin === opts.departureOffsetMin) || departureWindows[0];

  const baseRoutes = planSeatRoutes({
    originNodeId: seatWithExtras.entryNodeId,
    destinationId: opts.destinationId,
    waypointId: opts.waypointId,
    stepFreeOnly: opts.stepFreeOnly || opts.wheelchairCompanion,
    emergencyMode,
    blockedZones,
    zones: s.zones,
    waitTimes: s.waitTimes,
    seat: seatWithExtras,
  });

  const plannedRoutes =
    opts.departureOffsetMin > 0 && offsetWin?.route && !emergencyMode
      ? {
          ...baseRoutes,
          [opts.routeProfile]: offsetWin.route,
        }
      : baseRoutes;

  return {
    plannedRoutes,
    departureWindows,
    bestDepartureWindow,
    gateLoadBalance: computeGateLoadBalance(s.zones, simulator.gateCapacities, blockedZones),
  };
}

const DEFAULT_SEAT = buildSeatFromSector(simulator.state.venueId, 'section_101', 'Lower', 'G', 14, {
  groupSize: 1,
  wheelchairCompanion: false,
});

const INITIAL_PLAN = computePlanState({
  selectedSeat: DEFAULT_SEAT,
  destinationId: 'gate_a',
  waypointId: null,
  routeProfile: 'fastest',
  departureOffsetMin: 0,
  stepFreeOnly: false,
  groupSize: 1,
  wheelchairCompanion: false,
});

let followThroughGuard = false;

export const useCrowdStore = create<CrowdStoreState>((set, get) => ({
  ...buildSnapshot(),
  managedAlerts: [],
  activeRoute: null,
  selectedZoneId: null,
  selectedSeat: DEFAULT_SEAT,
  destinationId: 'gate_a',
  waypointId: null,
  routeProfile: 'fastest',
  departureOffsetMin: 0,
  stepFreeOnly: false,
  groupSize: 1,
  wheelchairCompanion: false,
  followThroughEnabled: false,
  ...INITIAL_PLAN,
  savedPlans: [],
  operatorNotes: [],
  chatMessages: [
    {
      id: 1,
      sender: 'ai',
      text: 'CrowdSense Copilot ready. Ask about your seat route, multi-gate split, best time to leave, or shortest wait time — replies include live metrics and one-click actions.',
      timestamp: new Date().toISOString(),
    },
  ],
  toastQueue: [],

  initBridge: () => {
    if (initialized) return;
    initialized = true;

    // Hydrate Ops Admin overrides from localStorage so /admin.html changes reflect immediately
    const persisted = loadPersistedOverrides();
    if (persisted) {
      simulator.applyOverrides(persisted, false);
    }

    const sync = () => {
      set(buildSnapshot());
    };

    const refreshPlan = () => {
      const st = get();
      return computePlanState({
        selectedSeat: st.selectedSeat,
        destinationId: st.destinationId,
        waypointId: st.waypointId,
        routeProfile: st.routeProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly: st.stepFreeOnly,
        groupSize: st.groupSize,
        wheelchairCompanion: st.wheelchairCompanion,
      });
    };

    simulator.on('simulation:status', sync);
    simulator.on('seed:changed', sync);
    simulator.on('overrides:changed', () => {
      routeCache.clear();
      set({ ...buildSnapshot(), ...refreshPlan() });
    });
    simulator.on('venue:changed', () => {
      routeCache.clear();
      const snap = buildSnapshot();
      const nextSeat = get().selectedSeat
        ? { ...get().selectedSeat!, venueId: snap.venueId }
        : buildSeatFromSector(snap.venueId, 'section_101', 'Lower', 'G', 14);
      set({
        ...snap,
        activeRoute: null,
        selectedZoneId: null,
        selectedSeat: nextSeat,
        ...computePlanState({
          selectedSeat: nextSeat,
          destinationId: get().destinationId,
          waypointId: get().waypointId,
          routeProfile: get().routeProfile,
          departureOffsetMin: get().departureOffsetMin,
          stepFreeOnly: get().stepFreeOnly,
          groupSize: get().groupSize,
          wheelchairCompanion: get().wheelchairCompanion,
        }),
      });
    });
    simulator.on('source:changed', sync);
    simulator.on('mode:changed', () => {
      routeCache.clear();
      const snap = buildSnapshot();
      const isEmergencyNow = simulator.mode === 'emergency';
      const nextOffset = isEmergencyNow ? 0 : get().departureOffsetMin;
      set({
        ...snap,
        departureOffsetMin: nextOffset,
        ...computePlanState({
          selectedSeat: get().selectedSeat,
          destinationId: get().destinationId,
          waypointId: get().waypointId,
          routeProfile: get().routeProfile,
          departureOffsetMin: nextOffset,
          stepFreeOnly: get().stepFreeOnly,
          groupSize: get().groupSize,
          wheelchairCompanion: get().wheelchairCompanion,
        }),
      });
      const curr = get().activeRoute;
      if (curr) get().plotRoute(curr.startId, curr.endId);
    });
    simulator.on('update:heatmap', (zones: ZoneState[]) => {
      const snap = buildSnapshot();
      set({ ...snap, ...refreshPlan() });

      // Closed-loop congestion feedback on active tick (guarded against recursion)
      if (!followThroughGuard && simulator.isRunning && get().followThroughEnabled) {
        const active = get().plannedRoutes[get().routeProfile];
        const routeZones = getRouteZoneIds(active);
        if (routeZones.length > 0) {
          followThroughGuard = true;
          try {
            simulator.applyFollowThrough(routeZones, 0.032);
          } finally {
            followThroughGuard = false;
          }
        }
      }

      if (simulator.isRunning) {
        firebaseService.saveCrowdData(zones);
        firebaseService.triggerAlertIfHighDensity(zones);
      }
    });
    simulator.on('update:waitTimes', () => {
      set({ ...buildSnapshot(), ...refreshPlan() });
    });
    simulator.on('update:predictions', async (history: number[]) => {
      const analysis = (await CongestionPredictor.getAnalysis(history, simulator.state.zones)) as PredictionAnalysis;
      set({
        historicalDensity: [...history],
        prediction: analysis,
        firebaseStatus: firebaseService.getStatus(),
      });
      if (simulator.isRunning && analysis.isIncreasing && analysis.confidence > 0.6) {
        firebaseService.logPrediction(analysis);
      }
    });
    simulator.on('event:log', () => {
      set({ eventLog: [...simulator.eventLog] as EventLogEntry[] });
    });
    simulator.on('alert:structured', (ev: { message: string; severity?: AlertSeverity; zoneId?: string; timestamp?: string }) => {
      const id = ++alertCounter;
      const alert: ManagedAlert = {
        id,
        timestamp: ev.timestamp || new Date().toISOString(),
        message: String(ev.message),
        severity: (ev.severity || 'HIGH') as AlertSeverity,
        zoneId: ev.zoneId,
        acknowledged: false,
        ackedAt: null,
        ackedBy: null,
      };
      set((state) => ({
        managedAlerts: [alert, ...state.managedAlerts].slice(0, 40),
        toastQueue: [...state.toastQueue, { id, message: String(ev.message) }].slice(-3),
      }));
      if (typeof window !== 'undefined') {
        window.setTimeout(() => get().dismissToast(id), 5500);
      }
    });

    onAuthChanged(() => {
      set({ firebaseStatus: firebaseService.getStatus() });
    });
    initAuth().catch(() => {});

    // Load saved plans & operator notes asynchronously (local or Firestore)
    firebaseService.loadScenarioPlans(10).then((plans) => {
      if (Array.isArray(plans)) set({ savedPlans: plans as SavedPlan[] });
    }).catch(() => {});
    firebaseService.loadOperatorNotes(15).then((notes) => {
      if (Array.isArray(notes)) set({ operatorNotes: notes as OperatorNote[] });
    }).catch(() => {});

    sync();
  },

  startSimulation: () => simulator.startSimulation(),
  pauseSimulation: () => simulator.pauseSimulation(),

  resetSimulation: () => {
    routeCache.clear();
    simulator.reset();
    const snap = buildSnapshot();
    const resetSeat = buildSeatFromSector(snap.venueId, 'section_101', 'Lower', 'G', 14, {
      groupSize: 1,
      wheelchairCompanion: false,
    });
    set({
      ...snap,
      managedAlerts: [],
      activeRoute: null,
      selectedZoneId: null,
      selectedSeat: resetSeat,
      destinationId: 'gate_a',
      waypointId: null,
      routeProfile: 'fastest',
      departureOffsetMin: 0,
      stepFreeOnly: false,
      groupSize: 1,
      wheelchairCompanion: false,
      followThroughEnabled: false,
      ...computePlanState({
        selectedSeat: resetSeat,
        destinationId: 'gate_a',
        waypointId: null,
        routeProfile: 'fastest',
        departureOffsetMin: 0,
        stepFreeOnly: false,
        groupSize: 1,
        wheelchairCompanion: false,
      }),
      toastQueue: [],
    });
  },

  setVenue: (venueId) => {
    routeCache.clear();
    simulator.setVenue(venueId);
  },

  setScenario: (scenario) => {
    routeCache.clear();
    simulator.simulateScenario(scenario);
  },

  setSimSeed: (seed) => {
    simulator.setSeed(seed, true);
  },

  toggleEmergency: () => {
    const next = simulator.mode === 'emergency' ? 'normal' : 'emergency';
    routeCache.clear();
    simulator.simulateScenario(next);
    firebaseService.logAnalyticsEvent('emergency_mode_toggled', { active: next === 'emergency' });
  },

  toggleZoneBlocked: (zoneId) => {
    routeCache.clear();
    simulator.toggleZoneBlocked(zoneId);
  },

  setDataSource: (sourceId) => simulator.setDataSource(sourceId),

  plotRoute: (startId, endId) => {
    if (!startId || !endId || startId === endId) return null;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const pathIds = routingEngine.calculatePath(startId, endId);
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!pathIds || pathIds.length < 2) {
      set({ activeRoute: null });
      return null;
    }

    const isEmergency = simulator.mode === 'emergency';
    const entersBlocked =
      isEmergency && pathIds.slice(1).some((id: string) => simulator.blockedZones.has(id));
    const zones = simulator.state.zones;
    const routeZones = pathIds.filter((id: string) => routingEngine.nodes[id]?.isZone);
    const avgDensity =
      routeZones.reduce((sum: number, id: string) => {
        const z = zones.find((item) => item.id === id);
        return sum + (z ? z.density : 0.5);
      }, 0) / (routeZones.length || 1);
    const minutes = Math.round((pathIds.length - 1) * 1.5 + avgDensity * 4);
    const cost = routingEngine.getPathCost(pathIds);
    const highZones = zones.filter((z) => z.density > 0.6);
    const avoidedCount = highZones.filter((z) => !pathIds.includes(z.id)).length;
    const pred = get().prediction;

    let explanation = 'Lowest-weight path selected across clear walkways using non-negative Dijkstra.';
    if (entersBlocked) explanation = 'Warning: no completely unblocked path exists. Follow venue staff instructions.';
    else if (isEmergency) explanation = 'Emergency routing active: interior zones penalized and blocked facilities avoided.';
    else if (pred.isIncreasing) explanation = 'Proactive reroute avoids zones with rising congestion trends.';

    const result: RouteResult = {
      startId,
      endId,
      pathIds,
      minutes,
      cost,
      entersBlocked,
      calcTimeMs: Number((t1 - t0).toFixed(2)),
      avoidedCount,
      explanation,
    };

    firebaseService.logAnalyticsEvent('route_calculated', {
      start: startId,
      end: endId,
      calc_time_ms: Math.round(result.calcTimeMs),
      is_emergency: isEmergency,
    });

    set({ activeRoute: result });
    return result;
  },

  clearRoute: () => set({ activeRoute: null }),
  selectZone: (zoneId) => set({ selectedZoneId: zoneId }),

  selectSeat: (seat) => {
    const st = get();
    const merged: SeatSelection = {
      ...seat,
      groupSize: seat.groupSize ?? st.groupSize,
      wheelchairCompanion: seat.wheelchairCompanion ?? st.wheelchairCompanion,
    };
    set({
      selectedSeat: merged,
      selectedZoneId: merged.sectionId,
      ...computePlanState({
        selectedSeat: merged,
        destinationId: st.destinationId,
        waypointId: st.waypointId,
        routeProfile: st.routeProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly: st.stepFreeOnly,
        groupSize: merged.groupSize || 1,
        wheelchairCompanion: Boolean(merged.wheelchairCompanion),
      }),
    });
  },

  clearSeat: () =>
    set({
      selectedSeat: null,
      plannedRoutes: { fastest: null, least_crowded: null, accessible: null },
      departureWindows: [],
      bestDepartureWindow: null,
    }),

  setDestinationId: (destinationId) => {
    const st = get();
    set({
      destinationId,
      ...computePlanState({
        selectedSeat: st.selectedSeat,
        destinationId,
        waypointId: st.waypointId,
        routeProfile: st.routeProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly: st.stepFreeOnly,
        groupSize: st.groupSize,
        wheelchairCompanion: st.wheelchairCompanion,
      }),
    });
  },

  setWaypointId: (waypointId) => {
    const st = get();
    set({
      waypointId,
      ...computePlanState({
        selectedSeat: st.selectedSeat,
        destinationId: st.destinationId,
        waypointId,
        routeProfile: st.routeProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly: st.stepFreeOnly,
        groupSize: st.groupSize,
        wheelchairCompanion: st.wheelchairCompanion,
      }),
    });
  },

  setRouteProfile: (routeProfile) => {
    const st = get();
    set({
      routeProfile,
      ...computePlanState({
        selectedSeat: st.selectedSeat,
        destinationId: st.destinationId,
        waypointId: st.waypointId,
        routeProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly: st.stepFreeOnly,
        groupSize: st.groupSize,
        wheelchairCompanion: st.wheelchairCompanion,
      }),
    });
  },

  setDepartureOffsetMin: (departureOffsetMin) => {
    const st = get();
    set({
      departureOffsetMin,
      ...computePlanState({
        selectedSeat: st.selectedSeat,
        destinationId: st.destinationId,
        waypointId: st.waypointId,
        routeProfile: st.routeProfile,
        departureOffsetMin,
        stepFreeOnly: st.stepFreeOnly,
        groupSize: st.groupSize,
        wheelchairCompanion: st.wheelchairCompanion,
      }),
    });
  },

  setStepFreeOnly: (stepFreeOnly) => {
    const st = get();
    const nextProfile: RouteProfile = stepFreeOnly ? 'accessible' : st.routeProfile;
    set({
      stepFreeOnly,
      routeProfile: nextProfile,
      ...computePlanState({
        selectedSeat: st.selectedSeat,
        destinationId: st.destinationId,
        waypointId: st.waypointId,
        routeProfile: nextProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly,
        groupSize: st.groupSize,
        wheelchairCompanion: st.wheelchairCompanion,
      }),
    });
  },

  setGroupSize: (size) => {
    const groupSize = Math.max(1, Math.min(8, Math.round(Number(size) || 1)));
    const st = get();
    const nextSeat = st.selectedSeat ? { ...st.selectedSeat, groupSize } : null;
    set({
      groupSize,
      selectedSeat: nextSeat,
      ...computePlanState({
        selectedSeat: nextSeat,
        destinationId: st.destinationId,
        waypointId: st.waypointId,
        routeProfile: st.routeProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly: st.stepFreeOnly,
        groupSize,
        wheelchairCompanion: st.wheelchairCompanion,
      }),
    });
  },

  setWheelchairCompanion: (wheelchairCompanion) => {
    const st = get();
    const nextStepFree = wheelchairCompanion ? true : st.stepFreeOnly;
    const nextProfile: RouteProfile = wheelchairCompanion ? 'accessible' : st.routeProfile;
    const nextSeat = st.selectedSeat ? { ...st.selectedSeat, wheelchairCompanion } : null;
    set({
      wheelchairCompanion,
      stepFreeOnly: nextStepFree,
      routeProfile: nextProfile,
      selectedSeat: nextSeat,
      ...computePlanState({
        selectedSeat: nextSeat,
        destinationId: st.destinationId,
        waypointId: st.waypointId,
        routeProfile: nextProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly: nextStepFree,
        groupSize: st.groupSize,
        wheelchairCompanion,
      }),
    });
  },

  setFollowThroughEnabled: (followThroughEnabled) => set({ followThroughEnabled }),

  triggerFollowThroughPulse: () => {
    const st = get();
    const active = st.plannedRoutes[st.routeProfile];
    const zoneIds = getRouteZoneIds(active);
    if (zoneIds.length > 0) {
      followThroughGuard = true;
      try {
        simulator.applyFollowThrough(zoneIds, 0.055);
      } finally {
        followThroughGuard = false;
      }
    }
  },

  recomputeSeatPlan: () => {
    const st = get();
    set(
      computePlanState({
        selectedSeat: st.selectedSeat,
        destinationId: st.destinationId,
        waypointId: st.waypointId,
        routeProfile: st.routeProfile,
        departureOffsetMin: st.departureOffsetMin,
        stepFreeOnly: st.stepFreeOnly,
        groupSize: st.groupSize,
        wheelchairCompanion: st.wheelchairCompanion,
      })
    );
  },

  acknowledgeAlert: (id) =>
    set((state) => ({
      managedAlerts: state.managedAlerts.map((a) =>
        a.id === id
          ? { ...a, acknowledged: true, ackedAt: new Date().toISOString(), ackedBy: 'Operator' }
          : a
      ),
    })),

  acknowledgeAllAlerts: () => {
    const now = new Date().toISOString();
    set((state) => ({
      managedAlerts: state.managedAlerts.map((a) =>
        a.acknowledged ? a : { ...a, acknowledged: true, ackedAt: now, ackedBy: 'Operator' }
      ),
    }));
  },

  clearAckedAlerts: () =>
    set((state) => ({
      managedAlerts: state.managedAlerts.filter((a) => !a.acknowledged),
    })),

  exportAlertsJson: () => {
    const st = get();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        venue: st.venueName,
        mode: st.mode,
        seed: st.simSeed,
        blockedZones: st.blockedZones,
        alerts: st.managedAlerts,
      },
      null,
      2
    );
  },

  exportAlertsCsv: () => {
    const st = get();
    const header = ['id', 'timestamp', 'severity', 'zoneId', 'message', 'acknowledged', 'ackedAt', 'ackedBy'].join(',');
    const rows = st.managedAlerts.map((a) =>
      [a.id, a.timestamp, a.severity, a.zoneId || '', a.message, a.acknowledged, a.ackedAt || '', a.ackedBy || '']
        .map(safeCsvCell)
        .join(',')
    );
    return [header, ...rows].join('\n');
  },

  saveCurrentPlan: async (title, note) => {
    const st = get();
    const saved = (await firebaseService.saveScenarioPlan({
      title: title || `${st.venueName} · ${st.mode.toUpperCase()} (#${st.simSeed})`,
      venueId: st.venueId,
      mode: st.mode,
      seed: st.simSeed,
      destinationId: st.destinationId,
      routeProfile: st.routeProfile,
      note: note || '',
    })) as SavedPlan;
    set((state) => ({ savedPlans: [saved, ...state.savedPlans].slice(0, 20) }));
    return saved;
  },

  addOperatorNote: async (text) => {
    const saved = (await firebaseService.saveOperatorNote(text, 'CommandCenter')) as OperatorNote | null;
    if (!saved) return null;
    set((state) => ({ operatorNotes: [saved, ...state.operatorNotes].slice(0, 25) }));
    return saved;
  },

  sendChatMessage: (text) => {
    const clean = text.trim();
    if (!clean) return;
    const userMsg: ChatMessage = {
      id: ++chatCounter,
      sender: 'user',
      text: clean,
      timestamp: new Date().toISOString(),
    };
    const st = get();
    const activePlanned = st.plannedRoutes[st.routeProfile];
    const destMeta = DESTINATIONS.find((d) => d.id === st.destinationId);
    const wpMeta = st.waypointId ? WAYPOINTS.find((w) => w.id === st.waypointId) : null;

    const reply = chatbotEngine.getCopilotResponse(clean, {
      selectedSeat: st.selectedSeat,
      destinationId: st.destinationId,
      destinationLabel: destMeta?.label,
      waypointId: st.waypointId,
      waypointLabel: wpMeta?.label,
      routeProfile: st.routeProfile,
      stepFreeOnly: st.stepFreeOnly,
      departureOffsetMin: st.departureOffsetMin,
      followThroughEnabled: st.followThroughEnabled,
      activeEtaMin: activePlanned?.etaMin,
      bestDepartureWindow: st.bestDepartureWindow,
      gateLoadBalance: st.gateLoadBalance,
      prediction: st.prediction,
    });

    const aiMsg: ChatMessage = {
      id: ++chatCounter,
      sender: 'ai',
      text: reply.text,
      timestamp: new Date().toISOString(),
      actions: reply.actions as CopilotAction[],
      citations: reply.citations,
    };
    set((state) => ({
      chatMessages: [...state.chatMessages, userMsg, aiMsg],
    }));
  },

  executeCopilotAction: (action) => {
    const st = get();
    if (action.type === 'set_destination' && typeof action.value === 'string') {
      st.setDestinationId(action.value as DestinationId);
    } else if (action.type === 'apply_window' && typeof action.value === 'number') {
      st.setDepartureOffsetMin(action.value as DepartureOffsetMin);
    } else if (action.type === 'toggle_block_zone' && typeof action.value === 'string') {
      st.toggleZoneBlocked(action.value);
    } else if (action.type === 'enable_step_free') {
      st.setStepFreeOnly(true);
    } else if (action.type === 'toggle_follow_through') {
      const next = typeof action.value === 'boolean' ? action.value : !st.followThroughEnabled;
      st.setFollowThroughEnabled(next);
      if (next) st.triggerFollowThroughPulse();
    }
  },

  dismissToast: (id) =>
    set((state) => ({
      toastQueue: state.toastQueue.filter((t) => t.id !== id),
    })),
}));

export { DATA_SOURCES, VENUES, SCENARIOS };
