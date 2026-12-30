import { simulator } from '../simulation/simulator.js';
import { CongestionPredictor } from '../ai/predictor.js';

const EXIT_IDS = new Set(['gate_a', 'gate_b']);

export class Heatmap {
  constructor(layerId) {
    this.layer = typeof document !== 'undefined' ? document.getElementById(layerId) : null;
    this.elements = {};

    // Tooltip
    this.tooltip = typeof document !== 'undefined' ? document.getElementById('zone-tooltip') : null;
    this.ttTitle = typeof document !== 'undefined' ? document.getElementById('tt-title') : null;
    this.ttDensity = typeof document !== 'undefined' ? document.getElementById('tt-density') : null;
    this.ttWaitMsg = typeof document !== 'undefined' ? document.getElementById('tt-wait') : null;
    this.ttWaitContainer = typeof document !== 'undefined' ? document.getElementById('tt-wait-container') : null;
    this.ttSuggestion = typeof document !== 'undefined' ? document.getElementById('tt-suggestion') : null;

    // Zone details drawer
    this.sidebar = typeof document !== 'undefined' ? document.getElementById('zone-details-sidebar') : null;
    this.zdTitle = typeof document !== 'undefined' ? document.getElementById('zd-title') : null;
    this.zdType = typeof document !== 'undefined' ? document.getElementById('zd-type') : null;
    this.zdDensity = typeof document !== 'undefined' ? document.getElementById('zd-density') : null;
    this.zdStatus = typeof document !== 'undefined' ? document.getElementById('zd-status') : null;
    this.zdWaitContainer = typeof document !== 'undefined' ? document.getElementById('zd-wait-container') : null;
    this.zdWait = typeof document !== 'undefined' ? document.getElementById('zd-wait') : null;
    this.zdTrend = typeof document !== 'undefined' ? document.getElementById('zd-trend') : null;
    this.zdSuggestion = typeof document !== 'undefined' ? document.getElementById('zd-suggestion') : null;
    this.zdForecast = typeof document !== 'undefined' ? document.getElementById('zd-forecast') : null;
    this.zdClose = typeof document !== 'undefined' ? document.getElementById('zd-close-btn') : null;
    this.zdRouteBtn = typeof document !== 'undefined' ? document.getElementById('zd-route-to-btn') : null;
    this.mapContainer = typeof document !== 'undefined' ? document.querySelector('.stadium-container') : null;

    this.activeZoneId = null;

    if (this.zdClose) {
      this.zdClose.addEventListener('click', () => this.closeSidebar());
    }
    if (this.zdRouteBtn) {
      this.zdRouteBtn.addEventListener('click', () => {
        if (!this.activeZoneId) return;
        const endSel = document.getElementById('route-end');
        if (endSel) {
          endSel.value = this.activeZoneId;
          endSel.dispatchEvent(new Event('change'));
          document.getElementById('route-start')?.focus();
        }
        this.closeSidebar();
      });
    }
  }

  getColorForDensity(density) {
    if (density < 0.45) return '#10b981'; // Emerald — clear
    if (density < 0.75) return '#f59e0b'; // Amber — moderate
    return '#ef4444'; // Rose — high
  }

  getStatusLabel(zone, isBlocked, isEmergency) {
    if (isBlocked) return 'BLOCKED';
    if (isEmergency && EXIT_IDS.has(zone.id)) return zone.density >= 0.85 ? 'EXIT · BUSY' : 'EVAC EXIT';
    if (zone.density >= 0.85) return 'CRITICAL';
    if (zone.density >= 0.75) return 'HIGH';
    if (zone.density >= 0.45) return 'MODERATE';
    return EXIT_IDS.has(zone.id) ? 'OPEN' : 'CLEAR';
  }

  update(zones) {
    if (!this.layer || !Array.isArray(zones)) return;
    const isEmergency = simulator.mode === 'emergency';

    zones.forEach((zone) => {
      let el = this.elements[zone.id];
      if (!el) {
        el = document.getElementById(`zone-${zone.id}`);
        this.elements[zone.id] = el;
        if (el) {
          el.setAttribute('role', 'button');
          el.setAttribute('tabindex', '0');
          el.addEventListener('mousemove', (e) => this.showTooltip(e, zone.id));
          el.addEventListener('mouseleave', () => this.hideTooltip());
          el.addEventListener('click', () => this.openSidebar(zone.id));
          el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              this.openSidebar(zone.id);
            }
          });
        }
      }
      if (!el) return;

      const pct = Math.round(zone.density * 100);
      const isBlocked = isEmergency && Boolean(simulator.blockedZones?.has(zone.id));
      const statusText = this.getStatusLabel(zone, isBlocked, isEmergency);

      el.setAttribute(
        'aria-label',
        `${zone.name}: ${pct}% density, ${statusText}. Press Enter for details.`
      );

      const zoneHistory = simulator.state.zoneHistories?.[zone.id] || simulator.state.historicalDensity;
      const isProactivelyCongested = CongestionPredictor.predictProactiveCongestion(zone, zoneHistory);
      el.classList.toggle('risky-zone', isProactivelyCongested && !isBlocked);
      el.classList.toggle('blocked-zone', isBlocked);

      const color = isBlocked ? '#475569' : this.getColorForDensity(zone.density);
      el.style.fill = color;
      el.style.fillOpacity = isBlocked ? '0.65' : String(Math.min(0.68, 0.22 + zone.density * 0.44));
      el.style.stroke = isBlocked ? '#ef4444' : color;
      el.style.strokeOpacity = isBlocked ? '0.9' : '0.85';
      el.style.transition = 'fill 0.6s ease, fill-opacity 0.6s ease, stroke 0.6s ease';

      // Inline density readout inside the digital twin SVG
      const metricEl = document.getElementById(`metric-${zone.id}`);
      if (metricEl) {
        metricEl.textContent = isBlocked ? 'CLOSED' : `${pct}%`;
        metricEl.setAttribute('fill', isBlocked ? '#fca5a5' : '#f8fafc');
      }

      // Gate / zone status chip inside SVG
      const statusEl = document.getElementById(`status-text-${zone.id}`);
      if (statusEl) {
        statusEl.textContent = statusText;
        statusEl.setAttribute(
          'fill',
          isBlocked
            ? '#fca5a5'
            : zone.density >= 0.75
              ? '#fecaca'
              : zone.density >= 0.45
                ? '#fde68a'
                : '#a7f3d0'
        );
      }

      // Blocked hatch overlay toggle
      const hatchEl = document.getElementById(`blocked-${zone.id}`);
      if (hatchEl) {
        hatchEl.style.display = isBlocked ? 'block' : 'none';
      }

      if (this.activeZoneId === zone.id && this.sidebar && !this.sidebar.classList.contains('hidden')) {
        this.updateSidebarData(zone);
      }
    });
  }

  showTooltip(e, zoneId) {
    if (!this.tooltip) return;
    const state = simulator.state;
    const zone = state.zones.find((z) => z.id === zoneId);
    if (!zone) return;

    const isEmergency = simulator.mode === 'emergency';
    const isBlocked = isEmergency && Boolean(simulator.blockedZones?.has(zone.id));
    if (this.ttTitle) this.ttTitle.textContent = zone.name;
    if (this.ttDensity) {
      this.ttDensity.textContent = isBlocked ? 'BLOCKED' : `${Math.round(zone.density * 100)}% (sim)`;
    }

    if (this.ttWaitContainer && this.ttWaitMsg) {
      this.ttWaitContainer.classList.add('hidden');
      if (zone.id === 'food_court' || zone.id === 'restroom_north') {
        const wtId = zone.id === 'food_court' ? 'food' : 'rest';
        const wt = state.waitTimes.find((w) => w.id === wtId);
        if (wt && !isBlocked) {
          this.ttWaitMsg.textContent = `${wt.time} min (sim)`;
          this.ttWaitContainer.classList.remove('hidden');
        }
      }
    }

    if (this.ttSuggestion) {
      const zoneHistory = state.zoneHistories?.[zone.id] || state.historicalDensity;
      const analysis = CongestionPredictor.getTrendAnalysis(zoneHistory);
      const label = CongestionPredictor.getConfidenceLabel(analysis.confidence);

      if (isBlocked) {
        this.ttSuggestion.textContent = 'Blocked for emergency evacuation. Reroute to an open gate.';
        this.ttSuggestion.style.color = 'var(--red)';
      } else if (zone.density >= 0.75 || (analysis.isIncreasing && zone.density > 0.5)) {
        this.ttSuggestion.textContent = `Elevated congestion risk · ${label} conf. (${Math.round(analysis.confidence * 100)}%)`;
        this.ttSuggestion.style.color = 'var(--red)';
      } else {
        this.ttSuggestion.textContent = analysis.message;
        this.ttSuggestion.style.color = analysis.isIncreasing ? 'var(--amber)' : 'var(--green)';
      }
    }

    this.tooltip.classList.remove('hidden');
    const pad = 16;
    const maxLeft = (typeof window !== 'undefined' ? window.innerWidth : 1200) - 250;
    const left = Math.min(maxLeft, Math.max(pad, e.clientX + 14));
    const top = Math.max(pad, e.clientY - 12);
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
  }

  hideTooltip() {
    if (this.tooltip) this.tooltip.classList.add('hidden');
  }

  openSidebar(zoneId) {
    if (!this.sidebar) return;
    this.activeZoneId = zoneId;
    this.sidebar.classList.remove('hidden');
    this.mapContainer?.classList.add('dimmed-mode');

    Object.values(this.elements).forEach((el) => el?.classList.remove('active'));
    this.elements[zoneId]?.classList.add('active');

    const zone = simulator.state.zones.find((z) => z.id === zoneId);
    if (zone) this.updateSidebarData(zone, simulator.state);
  }

  closeSidebar() {
    if (!this.sidebar) return;
    this.sidebar.classList.add('hidden');
    this.mapContainer?.classList.remove('dimmed-mode');
    this.activeZoneId = null;
    Object.values(this.elements).forEach((el) => el?.classList.remove('active'));
  }

  updateSidebarData(zone, stateObj) {
    const state = stateObj || simulator.state;
    const isEmergency = simulator.mode === 'emergency';
    const isBlocked = isEmergency && Boolean(simulator.blockedZones?.has(zone.id));
    const zoneHistory = state.zoneHistories?.[zone.id] || state.historicalDensity;
    const analysis = CongestionPredictor.getTrendAnalysis(zoneHistory);
    const pct = Math.round(zone.density * 100);

    if (this.zdTitle) this.zdTitle.textContent = zone.name;
    if (this.zdType) {
      const types = { gate: 'Entry / Exit Gate', stand: 'Seating Grandstand', facility: 'Venue Facility' };
      this.zdType.textContent = types[zone.type] || 'Stadium Zone';
    }
    if (this.zdStatus) {
      const st = this.getStatusLabel(zone, isBlocked, isEmergency);
      this.zdStatus.textContent = st;
      this.zdStatus.className = `badge ${isBlocked || zone.density >= 0.75 ? 'badge-danger' : zone.density >= 0.45 ? 'badge-warning' : 'badge-ok'}`;
    }
    if (this.zdDensity) {
      this.zdDensity.textContent = isBlocked ? 'CLOSED' : `${pct}%`;
      this.zdDensity.className = isBlocked || zone.density >= 0.75 ? 'text-danger' : zone.density >= 0.45 ? 'text-warning' : 'text-success';
    }
    if (this.zdTrend) {
      this.zdTrend.style.width = `${pct}%`;
      this.zdTrend.style.background = isBlocked ? '#64748b' : this.getColorForDensity(zone.density);
    }

    if (this.zdWaitContainer && this.zdWait) {
      this.zdWaitContainer.style.display = 'none';
      if ((zone.id === 'food_court' || zone.id === 'restroom_north') && !isBlocked) {
        const wtId = zone.id === 'food_court' ? 'food' : 'rest';
        const wt = state.waitTimes.find((w) => w.id === wtId);
        if (wt) {
          this.zdWaitContainer.style.display = 'flex';
          this.zdWait.textContent = `${wt.time} min (sim)`;
        }
      }
    }

    if (this.zdSuggestion) {
      if (isBlocked) {
        this.zdSuggestion.textContent = 'Zone closed during active emergency evacuation. Direct traffic to Gate A or Gate B.';
      } else if (analysis.isIncreasing && zone.density > 0.5) {
        this.zdSuggestion.textContent = `Congestion rising (${CongestionPredictor.getConfidenceLabel(analysis.confidence)} confidence). Consider rerouting foot traffic.`;
      } else {
        this.zdSuggestion.textContent = analysis.message;
      }
    }

    if (this.zdForecast) {
      const f = analysis.forecast || [];
      if (f.length > 0) {
        this.zdForecast.textContent = f
          .map((pt) => `+${pt.step * 3}s: ${Math.round(pt.predictedDensity * 100)}%`)
          .join('  ·  ');
      } else {
        this.zdForecast.textContent = 'Start simulation to generate trend forecast.';
      }
    }
  }
}
