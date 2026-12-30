import { simulator } from '../simulation/simulator.js';
import { calculateDijkstraPath } from '../algorithms/dijkstra.js';
import { routeCache } from '../utils/cache.js';
import { CongestionPredictor } from '../ai/predictor.js';

export class Routing {
  constructor(svgLayerId) {
    this.layer = typeof document !== 'undefined' ? document.getElementById(svgLayerId) : null;

    // Core Zones (SVG coordinate space 1000x600)
    this.nodes = {
      gate_a: { x: 100, y: 300, isZone: true },
      gate_b: { x: 900, y: 300, isZone: true },
      section_101: { x: 500, y: 60, isZone: true },
      section_205: { x: 500, y: 540, isZone: true },
      food_court: { x: 850, y: 540, isZone: true },
      restroom_north: { x: 150, y: 60, isZone: true },
      // NavMesh intermediary nodes (corners wrapping the pitch)
      nw_corner: { x: 200, y: 150, isZone: false },
      sw_corner: { x: 200, y: 450, isZone: false },
      ne_corner: { x: 800, y: 150, isZone: false },
      se_corner: { x: 800, y: 450, isZone: false },
    };

    // Undirected graph edges
    this.edges = [
      ['gate_a', 'nw_corner'], ['gate_a', 'sw_corner'],
      ['restroom_north', 'nw_corner'], ['restroom_north', 'section_101'],
      ['section_101', 'nw_corner'], ['section_101', 'ne_corner'],
      ['gate_b', 'ne_corner'], ['gate_b', 'se_corner'],
      ['food_court', 'se_corner'], ['food_court', 'section_205'],
      ['section_205', 'sw_corner'], ['section_205', 'se_corner'],
      ['nw_corner', 'sw_corner'], ['nw_corner', 'ne_corner'],
      ['sw_corner', 'se_corner'], ['ne_corner', 'se_corner'],
    ];

    this.lastRouteMeta = null;
  }

  /** Exit nodes prioritized during emergency evacuation. */
  static EXIT_NODES = new Set(['gate_a', 'gate_b']);

  /** Strictly positive penalty for blocked zones (effectively impassable unless no alternative exists). */
  static BLOCKED_ZONE_PENALTY = 50000;
  /** Strictly non-negative surcharge added to non-exit interior zones during emergency mode (replaces negative exit bonus). */
  static EMERGENCY_NON_EXIT_PENALTY = 500;
  /** Density penalty multiplier during emergency mode. */
  static EMERGENCY_MULTIPLIER = 3;
  /** Weight penalty for zones with density > HIGH_DENSITY_THRESHOLD. */
  static HIGH_DENSITY_PENALTY = 2000;
  /** Weight penalty for zones with density > MEDIUM_DENSITY_THRESHOLD. */
  static MEDIUM_DENSITY_PENALTY = 500;
  /** Base multiplier for trend-based proactive penalty. */
  static TREND_PENALTY_BASE = 1000;
  /** Density threshold for high congestion penalty. */
  static HIGH_DENSITY_THRESHOLD = 0.8;
  /** Density threshold for medium congestion penalty. */
  static MEDIUM_DENSITY_THRESHOLD = 0.6;

  getDistance(n1, n2) {
    const a = this.nodes[n1];
    const b = this.nodes[n2];
    if (!a || !b) return Infinity;
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /**
   * Computes a strictly non-negative edge weight from n1 to n2.
   * Uses a non-exit surcharge in emergency mode rather than negative exit weights,
   * preserving Dijkstra's optimality guarantee.
   *
   * @param {string} n1
   * @param {string} n2
   * @returns {number} Non-negative edge weight.
   */
  getWeight(n1, n2) {
    const dist = this.getDistance(n1, n2);
    if (!Number.isFinite(dist)) return Routing.BLOCKED_ZONE_PENALTY;

    const state = simulator.state;
    const isEmergency = simulator.mode === 'emergency';
    const isBlocked = isEmergency && simulator.blockedZones?.has(n2);
    const isExit = Routing.EXIT_NODES.has(n2);
    let penalty = 0;

    // Entering a blocked zone during emergency is penalized heavily.
    // Leaving a blocked zone (n1 blocked, n2 open) remains allowed so evacuees can exit.
    if (isBlocked) {
      return Math.max(0, dist + Routing.BLOCKED_ZONE_PENALTY);
    }

    // Prefer exits without negative weights: add a surcharge to entering non-exit zones.
    if (isEmergency && !isExit && this.nodes[n2]?.isZone) {
      penalty += Routing.EMERGENCY_NON_EXIT_PENALTY;
    }

    if (this.nodes[n2]?.isZone) {
      const zData = state.zones.find((z) => z.id === n2);
      if (zData) {
        const multiplier = isEmergency ? Routing.EMERGENCY_MULTIPLIER : 1;

        // Reactive penalty (current density)
        if (zData.density > Routing.HIGH_DENSITY_THRESHOLD) {
          penalty += Routing.HIGH_DENSITY_PENALTY * multiplier;
        } else if (zData.density > Routing.MEDIUM_DENSITY_THRESHOLD) {
          penalty += Routing.MEDIUM_DENSITY_PENALTY * multiplier;
        }

        // Proactive penalty (predicted trend)
        const history = state.zoneHistories?.[n2] || state.historicalDensity;
        const analysis = CongestionPredictor.getTrendAnalysis(history);
        if (analysis.isIncreasing) {
          penalty += analysis.confidence * Routing.TREND_PENALTY_BASE;
        }
      }
    }

    return Math.max(0, dist + penalty);
  }

  /**
   * Computes total weight of a path using the current routing cost function.
   *
   * @param {string[]} pathIds
   * @returns {number}
   */
  getPathCost(pathIds) {
    if (!Array.isArray(pathIds) || pathIds.length < 2) return Infinity;
    let total = 0;
    for (let i = 0; i < pathIds.length - 1; i++) {
      total += this.getWeight(pathIds[i], pathIds[i + 1]);
    }
    return total;
  }

  /**
   * Finds the lowest-cost path from startId to the best reachable exit gate.
   *
   * @param {string} startId
   * @returns {{ exitId: string, path: string[], cost: number } | null}
   */
  findNearestExit(startId) {
    if (!startId || !this.nodes || !Object.prototype.hasOwnProperty.call(this.nodes, startId)) {
      return null;
    }

    let best = null;
    for (const exitId of Routing.EXIT_NODES) {
      if (!Object.prototype.hasOwnProperty.call(this.nodes, exitId)) continue;
      if (startId === exitId) {
        return { exitId, path: [exitId], cost: 0 };
      }
      const path = this.calculatePath(startId, exitId);
      if (path.length < 2) continue;
      const cost = this.getPathCost(path);
      if (!best || cost < best.cost) {
        best = { exitId, path, cost };
      }
    }
    return best;
  }

  calculatePath(startId, endId) {
    if (!startId || !endId || typeof startId !== 'string' || typeof endId !== 'string') {
      return [];
    }
    if (
      !this.nodes ||
      !Object.prototype.hasOwnProperty.call(this.nodes, startId) ||
      !Object.prototype.hasOwnProperty.call(this.nodes, endId)
    ) {
      return [];
    }

    const cached = routeCache.get(startId, endId);
    if (cached) return cached;

    const path = calculateDijkstraPath(
      startId,
      endId,
      this.nodes,
      this.edges,
      (n1, n2) => this.getWeight(n1, n2)
    );

    if (path.length > 0) {
      routeCache.set(startId, endId, path);
    }

    return path;
  }

  /**
   * Renders the optimal route onto the SVG layer and returns route metadata
   * (including pathIds so callers never need to recalculate).
   *
   * @param {string} startId
   * @param {string} endId
   * @returns {{ minutes: number, pathIds: string[], cost: number, entersBlocked: boolean } | null}
   */
  showRoute(startId, endId) {
    if (!this.layer) return null;
    this.layer.innerHTML = '';
    if (startId === endId) return null;

    const pathIds = this.calculatePath(startId, endId);
    if (pathIds.length < 2) {
      this.lastRouteMeta = null;
      return null;
    }

    let d = `M ${this.nodes[pathIds[0]].x} ${this.nodes[pathIds[0]].y}`;
    for (let i = 1; i < pathIds.length; i++) {
      d += ` L ${this.nodes[pathIds[i]].x} ${this.nodes[pathIds[i]].y}`;
    }

    const isEmergency = simulator.mode === 'emergency';
    const entersBlocked =
      isEmergency && pathIds.slice(1).some((id) => simulator.blockedZones?.has(id));

    // Subtle glow track behind the route line
    const track = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    track.setAttribute('d', d);
    track.setAttribute('stroke', entersBlocked ? 'rgba(224,80,80,0.18)' : 'rgba(59,130,246,0.12)');
    track.setAttribute('stroke-width', '12');
    track.setAttribute('fill', 'none');
    track.setAttribute('stroke-linecap', 'round');
    this.layer.appendChild(track);

    // Animated route line
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', d);
    line.setAttribute('class', 'path-line smart-route');
    if (entersBlocked) {
      line.setAttribute('stroke', '#e05050');
    }
    this.layer.appendChild(line);

    // Draw-on animation via stroke-dashoffset
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const len = line.getTotalLength ? line.getTotalLength() : 800;
        line.style.strokeDasharray = len;
        line.style.strokeDashoffset = len;
        line.style.transition = 'stroke-dashoffset 0.85s cubic-bezier(0.4,0,0.2,1)';
        requestAnimationFrame(() => {
          line.style.strokeDashoffset = 0;
        });
      });
    }

    // Start marker
    const sn = this.nodes[pathIds[0]];
    const startMark = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    startMark.setAttribute('x', sn.x);
    startMark.setAttribute('y', sn.y - 18);
    startMark.setAttribute('text-anchor', 'middle');
    startMark.setAttribute('font-size', '20');
    startMark.textContent = '📍';
    this.layer.appendChild(startMark);

    // End marker
    const en = this.nodes[pathIds[pathIds.length - 1]];
    const endMark = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    endMark.setAttribute('x', en.x);
    endMark.setAttribute('y', en.y - 18);
    endMark.setAttribute('text-anchor', 'middle');
    endMark.setAttribute('font-size', '20');
    endMark.textContent = isEmergency && Routing.EXIT_NODES.has(endId) ? '🚪' : '🎯';
    this.layer.appendChild(endMark);

    // Compute estimated transit time
    const zones = simulator.state.zones;
    const routeZones = pathIds.filter((id) => this.nodes[id].isZone);
    const avgDensity =
      routeZones.reduce((sum, id) => {
        const z = zones.find((item) => item.id === id);
        return sum + (z ? z.density : 0.5);
      }, 0) / (routeZones.length || 1);
    const minutes = Math.round((pathIds.length - 1) * 1.5 + avgDensity * 4);
    const cost = this.getPathCost(pathIds);

    this.lastRouteMeta = { minutes, pathIds, cost, entersBlocked };
    return this.lastRouteMeta;
  }

  clear() {
    if (this.layer) this.layer.innerHTML = '';
    this.lastRouteMeta = null;
  }
}
