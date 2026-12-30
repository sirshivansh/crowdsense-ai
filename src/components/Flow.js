import { simulator } from '../simulation/simulator.js';

/**
 * Animated walkway flow particles on the stadium digital twin SVG.
 * Particles render and animate ONLY while the simulation is actively running.
 */
export class Flow {
  constructor(layerId, routingInstance) {
    this.layer = typeof document !== 'undefined' ? document.getElementById(layerId) : null;
    this.svg = this.layer?.closest?.('svg') || null;
    this.routing = routingInstance;
    this.particles = [];
    this.initFlows();
  }

  initFlows() {
    if (!this.layer || !this.routing) return;

    const activeEdges = [
      ['gate_a', 'nw_corner'],
      ['nw_corner', 'section_101'],
      ['gate_b', 'ne_corner'],
      ['ne_corner', 'section_101'],
      ['food_court', 'se_corner'],
      ['se_corner', 'section_205'],
      ['nw_corner', 'sw_corner'],
      ['sw_corner', 'section_205'],
      ['restroom_north', 'nw_corner'],
      ['gate_a', 'sw_corner'],
      ['gate_b', 'se_corner'],
      ['ne_corner', 'se_corner'],
    ];

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    this.layer.appendChild(defs);

    activeEdges.forEach((edge, idx) => {
      const p1 = this.routing.nodes[edge[0]];
      const p2 = this.routing.nodes[edge[1]];
      if (!p1 || !p2) return;

      const pathId = `flow-path-${idx}`;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('id', pathId);
      path.setAttribute('d', `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`);
      defs.appendChild(path);

      for (let i = 0; i < 2; i++) {
        this.createParticle(pathId, edge, i * 2.2);
      }
    });

    simulator.on('update:heatmap', () => this.updateFlowSpeeds());
    simulator.on('simulation:status', (status) => this.setActive(status === 'running'));
    this.setActive(simulator.isRunning);
  }

  createParticle(pathId, edge, delay) {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('r', '2.5');
    circle.setAttribute('fill', '#22d3ee');
    circle.setAttribute('opacity', '0.75');

    const anim = document.createElementNS('http://www.w3.org/2000/svg', 'animateMotion');
    anim.setAttribute('dur', '5s');
    anim.setAttribute('repeatCount', 'indefinite');
    anim.setAttribute('begin', `${delay}s`);

    const mpath = document.createElementNS('http://www.w3.org/2000/svg', 'mpath');
    mpath.setAttribute('href', `#${pathId}`);
    anim.appendChild(mpath);
    circle.appendChild(anim);
    this.layer.appendChild(circle);

    this.particles.push({ circle, anim, edge });
  }

  setActive(active) {
    if (!this.layer) return;
    this.layer.classList.toggle('flow-active', active);
    this.layer.style.opacity = active ? '1' : '0';
    if (this.svg) {
      if (active && typeof this.svg.unpauseAnimations === 'function') {
        this.svg.unpauseAnimations();
      } else if (!active && typeof this.svg.pauseAnimations === 'function') {
        this.svg.pauseAnimations();
      }
    }
  }

  updateFlowSpeeds() {
    const state = simulator.state;
    this.particles.forEach((p) => {
      let d1 = 0.4;
      let d2 = 0.4;
      if (this.routing.nodes[p.edge[0]]?.isZone) {
        const z1 = state.zones.find((z) => z.id === p.edge[0]);
        if (z1) d1 = z1.density;
      }
      if (this.routing.nodes[p.edge[1]]?.isZone) {
        const z2 = state.zones.find((z) => z.id === p.edge[1]);
        if (z2) d2 = z2.density;
      }

      const avgD = (d1 + d2) / 2;
      const newDur = 3.2 + avgD * 7.5;
      p.anim.setAttribute('dur', `${newDur.toFixed(1)}s`);

      if (avgD >= 0.8) {
        p.circle.setAttribute('fill', '#ef4444');
      } else if (avgD >= 0.55) {
        p.circle.setAttribute('fill', '#f59e0b');
      } else {
        p.circle.setAttribute('fill', '#22d3ee');
      }
    });
  }
}
