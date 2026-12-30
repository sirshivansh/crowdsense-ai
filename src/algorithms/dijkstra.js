/**
 * Calculates the shortest path between two nodes using Dijkstra's algorithm.
 * Strictly requires non-negative, finite edge weights to preserve optimality.
 *
 * @param {string} startId
 * @param {string} endId
 * @param {Record<string, object>} nodes
 * @param {Array<[string, string]>} edges
 * @param {(from: string, to: string) => number} [getWeightFn]
 * @returns {string[]} Ordered list of node IDs from startId to endId, or [] if unreachable.
 */
export function calculateDijkstraPath(startId, endId, nodes, edges, getWeightFn) {
  if (!nodes || typeof nodes !== 'object' || !Array.isArray(edges)) return [];
  if (typeof startId !== 'string' || typeof endId !== 'string') return [];
  if (
    !Object.prototype.hasOwnProperty.call(nodes, startId) ||
    !Object.prototype.hasOwnProperty.call(nodes, endId)
  ) {
    return [];
  }
  if (startId === endId) return [startId];

  // Build adjacency list once (avoids scanning full edge list per node)
  const adjacency = new Map();
  const distances = new Map();
  const previous = new Map();
  const unvisited = new Set();

  for (const nodeId of Object.keys(nodes)) {
    if (!nodes[nodeId]) continue;
    adjacency.set(nodeId, []);
    distances.set(nodeId, Infinity);
    previous.set(nodeId, null);
    unvisited.add(nodeId);
  }

  if (!unvisited.has(startId) || !unvisited.has(endId)) return [];

  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length < 2) continue;
    const [a, b] = edge;
    if (!adjacency.has(a) || !adjacency.has(b)) continue;
    adjacency.get(a).push(b);
    adjacency.get(b).push(a);
  }

  distances.set(startId, 0);

  while (unvisited.size > 0) {
    let current = null;
    let minDist = Infinity;
    for (const nodeId of unvisited) {
      const d = distances.get(nodeId);
      if (d < minDist) {
        minDist = d;
        current = nodeId;
      }
    }

    if (current === null || minDist === Infinity) break;
    if (current === endId) break;

    unvisited.delete(current);

    for (const neighbor of adjacency.get(current)) {
      if (!unvisited.has(neighbor)) continue;

      const weight = getWeightFn ? getWeightFn(current, neighbor) : 1;
      if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) {
        throw new RangeError(
          `Dijkstra requires finite non-negative edge weights (got ${String(weight)} for ${current} -> ${neighbor})`
        );
      }

      const alt = minDist + weight;
      if (alt < distances.get(neighbor)) {
        distances.set(neighbor, alt);
        previous.set(neighbor, current);
      }
    }
  }

  if (distances.get(endId) === Infinity) return [];

  const path = [];
  let curr = endId;
  while (curr !== null && curr !== undefined) {
    path.unshift(curr);
    curr = previous.get(curr) ?? null;
  }

  return path.length > 0 && path[0] === startId ? path : [];
}
