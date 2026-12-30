import Chart from 'chart.js/auto';
import { simulator, DATA_SOURCES, VENUES } from './simulation/simulator.js';
import { Heatmap } from './components/Heatmap.js';
import { Routing } from './components/Routing.js';
import { Flow } from './components/Flow.js';
import { WaitTimes } from './components/WaitTimes.js';
import { Chatbot } from './components/Chatbot.js';
import { CongestionPredictor } from './ai/predictor.js';
import { firebaseService, initAuth, onAuthChanged } from './services/firebaseService.js';
import { routeCache } from './utils/cache.js';

const HIGH_DENSITY_THRESHOLD = 0.85;
const RISK_THRESHOLD = 0.75;

function formatClock(isoString) {
  const d = isoString ? new Date(isoString) : new Date();
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
}

function buildDensitySeries(history, forecast) {
  const histLen = history.length;
  const labels = history.map((_, i) =>
    i === histLen - 1 ? 'Now' : `-${(histLen - 1 - i) * 3}s`
  );
  forecast.forEach((pt) => labels.push(`+${pt.step * 3}s`));

  const historicalData = history.concat(Array(forecast.length).fill(null));
  const lastVal = histLen > 0 ? history[histLen - 1] : null;
  const forecastData = Array(Math.max(0, histLen - 1)).fill(null);
  const upperData = Array(Math.max(0, histLen - 1)).fill(null);
  const lowerData = Array(Math.max(0, histLen - 1)).fill(null);

  if (lastVal !== null) {
    forecastData.push(lastVal);
    upperData.push(lastVal);
    lowerData.push(lastVal);
  }
  forecast.forEach((pt) => {
    forecastData.push(pt.predictedDensity);
    upperData.push(pt.upperBound);
    lowerData.push(pt.lowerBound);
  });

  return { labels, historicalData, forecastData, upperData, lowerData };
}

function zoneBarColor(density) {
  if (density >= 0.75) return '#ef4444';
  if (density >= 0.45) return '#f59e0b';
  return '#10b981';
}

document.addEventListener('DOMContentLoaded', async () => {
  // ── Core Components (simulator starts IDLE — never auto-starts)
  const heatmap = new Heatmap('heatmap-layer');
  const routing = new Routing('route-layer');
  new Flow('flow-layer', routing);
  const waitTimes = new WaitTimes('wait-list-container');
  new Chatbot();

  // ── Elements
  const venueSelect = document.getElementById('venue-selector');
  const sourceSelect = document.getElementById('data-source-selector');
  const sourceBadge = document.getElementById('data-source-badge');
  const sourceDesc = document.getElementById('data-source-description');
  const scenarioSelect = document.getElementById('scenario-selector');
  const twinTitle = document.getElementById('twin-venue-title');

  const btnStart = document.getElementById('btn-sim-start');
  const btnPause = document.getElementById('btn-sim-pause');
  const btnReset = document.getElementById('btn-sim-reset');
  const simStatusPill = document.getElementById('sim-status-pill');
  const simStatusText = document.getElementById('sim-status-text');
  const emergencyBtn = document.getElementById('btn-emergency');
  const emergencyBanner = document.getElementById('emergency-banner');

  const timelineList = document.getElementById('event-timeline-list');
  const timelineCount = document.getElementById('timeline-count');

  // ── Populate Venue & Data Source Selectors
  if (venueSelect) {
    VENUES.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = `${v.name} (${(v.capacity / 1000).toFixed(0)}k cap)`;
      venueSelect.appendChild(opt);
    });
    venueSelect.value = simulator.venueId;
  }

  if (sourceSelect) {
    Object.values(DATA_SOURCES).forEach((src) => {
      const opt = document.createElement('option');
      opt.value = src.id;
      opt.textContent = src.available ? `${src.label} (${src.badge})` : `${src.label} — ${src.badge}`;
      sourceSelect.appendChild(opt);
    });
    sourceSelect.value = simulator.dataSource;
  }

  function updateSourceBanner(sourceObj) {
    if (!sourceObj) return;
    const isDemo = sourceObj.id === 'demo_simulator';
    const fbStatus = firebaseService.getStatus();
    if (sourceBadge) {
      if (sourceObj.id === 'live_firebase' && fbStatus.connected) {
        sourceBadge.textContent = fbStatus.writesEnabled ? 'FIREBASE RW' : 'FIREBASE READ';
        sourceBadge.classList.remove('badge-warn');
      } else {
        sourceBadge.textContent = sourceObj.badge;
        sourceBadge.classList.toggle('badge-warn', !isDemo);
      }
    }
    if (sourceDesc) {
      if (sourceObj.id === 'live_firebase' && fbStatus.connected) {
        sourceDesc.textContent = `Firebase project "${fbStatus.projectId}" is initialized (${fbStatus.writesEnabled ? 'throttled writes enabled' : 'writes disabled in demo mode'}). Map continues showing Demo Simulator baseline.`;
      } else {
        sourceDesc.textContent = sourceObj.description;
      }
    }
  }

  function updateSimulationControls(status) {
    if (simStatusPill) {
      simStatusPill.className = `sim-status status-${status}`;
    }
    if (simStatusText) simStatusText.textContent = status.toUpperCase();
    if (btnStart) {
      btnStart.disabled = status === 'running';
      btnStart.textContent = status === 'paused' ? '▶ Resume' : '▶ Start';
    }
    if (btnPause) btnPause.disabled = status !== 'running';

    const simHealthPill = document.getElementById('status-sim-pill');
    if (simHealthPill) {
      simHealthPill.textContent = '';
      const dot = document.createElement('span');
      dot.className = status === 'running' ? 'dot green' : status === 'paused' ? 'dot amber' : 'dot grey';
      dot.setAttribute('aria-hidden', 'true');
      simHealthPill.append(dot, document.createTextNode(` Simulator: ${status.toUpperCase()}`));
    }
  }

  function setStatusPill(id, label, isActive, text) {
    const pill = document.getElementById(id);
    if (!pill) return;
    pill.textContent = '';
    const dot = document.createElement('span');
    dot.className = isActive ? 'dot green' : 'dot grey';
    dot.setAttribute('aria-hidden', 'true');
    pill.append(dot, document.createTextNode(` ${label}: ${text}`));
  }

  function refreshServiceHealth(predictionSource = 'local_wrc') {
    const fb = firebaseService.getStatus();
    setStatusPill('status-firebase-pill', 'Firebase', fb.connected, fb.connected ? (fb.writesEnabled ? 'RW' : 'RO') : 'OFF');
    setStatusPill('status-analytics-pill', 'Analytics', fb.analyticsActive, fb.analyticsActive ? 'ON' : 'OFF');
    setStatusPill('status-auth-pill', 'Auth', fb.authenticated, fb.authenticated ? 'OK' : 'OFF');
    setStatusPill('status-vertex-pill', 'AI', true, predictionSource === 'vertex_ai' ? 'Vertex' : 'WRC');
    const sourceChip = document.getElementById('ai-source-chip');
    if (sourceChip) sourceChip.textContent = predictionSource === 'vertex_ai' ? 'Vertex AI' : 'Local WRC';
    const engineSub = document.getElementById('kpi-engine-sub');
    if (engineSub) engineSub.textContent = `Engine: ${predictionSource === 'vertex_ai' ? 'Vertex AI' : 'Local WRC'}`;
  }

  // ── Toast Overlay (XSS-safe textContent)
  function showAlertBanner(msg) {
    const container = document.getElementById('alert-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'alert-toast';
    toast.setAttribute('role', 'alert');

    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '⚠';

    const text = document.createElement('span');
    text.className = 'alert-message';
    text.textContent = String(msg ?? '');

    const closeBtn = document.createElement('button');
    closeBtn.className = 'close-btn';
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '✕';

    toast.append(icon, text, closeBtn);
    container.appendChild(toast);

    let removed = false;
    const removeToast = () => {
      if (removed) return;
      removed = true;
      toast.classList.add('removing');
      setTimeout(() => {
        if (container.contains(toast)) container.removeChild(toast);
      }, 220);
    };

    closeBtn.addEventListener('click', removeToast);
    setTimeout(removeToast, 5000);
  }

  // ── Charts (Bottom Analytics Strip)
  const densityCanvas = document.getElementById('densityChart');
  const zoneBarCanvas = document.getElementById('zoneBarChart');
  let densityChart = null;
  let zoneBarChart = null;

  if (densityCanvas) {
    const initHist = simulator.state.historicalDensity;
    const initForecast = CongestionPredictor.forecast(initHist, 3);
    const series = buildDensitySeries(initHist, initForecast);

    densityChart = new Chart(densityCanvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: series.labels,
        datasets: [
          {
            label: 'Observed (sim)',
            data: series.historicalData,
            borderColor: '#3b82f6',
            backgroundColor: 'rgba(59,130,246,0.12)',
            borderWidth: 2,
            pointRadius: 2.5,
            fill: true,
            tension: 0.35,
          },
          {
            label: 'Forecast (WRC)',
            data: series.forecastData,
            borderColor: '#22d3ee',
            borderDash: [5, 5],
            borderWidth: 2,
            pointRadius: 2.5,
            fill: false,
            tension: 0.35,
          },
          {
            label: 'Upper',
            data: series.upperData,
            borderColor: 'rgba(34,211,238,0.22)',
            borderDash: [2, 3],
            borderWidth: 1,
            pointRadius: 0,
            fill: false,
            tension: 0.35,
          },
          {
            label: 'Lower',
            data: series.lowerData,
            borderColor: 'rgba(34,211,238,0.22)',
            borderDash: [2, 3],
            borderWidth: 1,
            pointRadius: 0,
            fill: '-1',
            backgroundColor: 'rgba(34,211,238,0.08)',
            tension: 0.35,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: {
          y: {
            beginAtZero: true,
            max: 1.0,
            ticks: { color: '#64748b', callback: (v) => `${Math.round(Number(v) * 100)}%` },
            grid: { color: 'rgba(148,163,184,0.08)' },
          },
          x: {
            ticks: { color: '#64748b' },
            grid: { color: 'rgba(148,163,184,0.05)' },
          },
        },
        plugins: {
          legend: {
            labels: {
              filter: (item) => item.text !== 'Upper' && item.text !== 'Lower',
              color: '#94a3b8',
              boxWidth: 10,
              font: { size: 10 },
            },
          },
        },
      },
    });
  }

  if (zoneBarCanvas) {
    zoneBarChart = new Chart(zoneBarCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: simulator.state.zones.map((z) => z.name),
        datasets: [
          {
            label: 'Density %',
            data: simulator.state.zones.map((z) => Math.round(z.density * 100)),
            backgroundColor: simulator.state.zones.map((z) => zoneBarColor(z.density)),
            borderRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        indexAxis: 'y',
        scales: {
          x: {
            beginAtZero: true,
            max: 100,
            ticks: { color: '#64748b', callback: (v) => `${v}%` },
            grid: { color: 'rgba(148,163,184,0.08)' },
          },
          y: {
            ticks: { color: '#cbd5e1', font: { size: 11 } },
            grid: { display: false },
          },
        },
        plugins: { legend: { display: false } },
      },
    });
  }

  // ── KPI & Intelligence Updaters
  function updateKPIs(zones) {
    const avg = zones.reduce((sum, z) => sum + z.density, 0) / (zones.length || 1);
    const safetyPct = Math.round((1 - avg) * 100);
    const activeAlertCount = zones.filter((z) => z.density >= HIGH_DENSITY_THRESHOLD).length;
    const forecastRiskCount = zones.filter((z) => {
      if (z.density >= RISK_THRESHOLD) return true;
      const h = simulator.state.zoneHistories?.[z.id] || simulator.state.historicalDensity;
      const f = CongestionPredictor.forecast(h, 3);
      return f.some((pt) => pt.predictedDensity >= RISK_THRESHOLD);
    }).length;

    const attEl = document.getElementById('live-attendance');
    const capEl = document.getElementById('kpi-capacity');
    const avgEl = document.getElementById('kpi-avg-density');
    const densStateEl = document.getElementById('kpi-density-state');
    const safetyEl = document.getElementById('safety-score');
    const alertsEl = document.getElementById('kpi-active-alerts');
    const alertsSubEl = document.getElementById('kpi-alert-sub');
    const riskEl = document.getElementById('kpi-forecast-zones');

    if (attEl) attEl.textContent = simulator.state.attendance.toLocaleString();
    if (capEl) capEl.textContent = `Capacity: ${simulator.state.capacity.toLocaleString()} (sim)`;

    if (avgEl) avgEl.textContent = `${Math.round(avg * 100)}%`;
    if (densStateEl) {
      densStateEl.textContent = avg >= 0.75 ? 'High load' : avg >= 0.45 ? 'Moderate load' : 'Clear flow';
    }

    if (safetyEl) {
      safetyEl.textContent = `${safetyPct}%`;
      safetyEl.className = `kpi-value mono ${safetyPct >= 60 ? 'text-success' : safetyPct >= 35 ? 'text-warning' : 'text-danger'}`;
    }

    if (alertsEl) {
      alertsEl.textContent = String(activeAlertCount);
      alertsEl.className = `kpi-value mono ${activeAlertCount > 0 ? 'text-danger' : 'text-success'}`;
    }
    if (alertsSubEl) {
      alertsSubEl.textContent =
        activeAlertCount > 0
          ? `${activeAlertCount} zone${activeAlertCount > 1 ? 's' : ''} ≥ 85% density`
          : 'No threshold breaches';
    }

    if (riskEl) {
      riskEl.textContent = String(forecastRiskCount);
      riskEl.className = `kpi-value mono ${forecastRiskCount >= 3 ? 'text-danger' : forecastRiskCount > 0 ? 'text-warning' : 'text-success'}`;
    }

    if (zoneBarChart) {
      zoneBarChart.data.labels = zones.map((z) => z.name);
      zoneBarChart.data.datasets[0].data = zones.map((z) => Math.round(z.density * 100));
      zoneBarChart.data.datasets[0].backgroundColor = zones.map((z) => zoneBarColor(z.density));
      zoneBarChart.update('none');
    }
  }

  function updateRecommendations(state) {
    const actionEl = document.getElementById('ai-action');
    const reasonEl = document.getElementById('ai-reason');
    const listEl = document.getElementById('suggestion-list-container');
    if (!actionEl || !reasonEl || !listEl) return;

    const isEmergency = simulator.mode === 'emergency';
    const openZones = state.zones.filter((z) => !(isEmergency && simulator.blockedZones.has(z.id)));
    const sorted = [...openZones].sort((a, b) => a.density - b.density);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const analysis = CongestionPredictor.getTrendAnalysis(state.historicalDensity);

    if (isEmergency) {
      const exits = openZones
        .filter((z) => z.id === 'gate_a' || z.id === 'gate_b')
        .sort((a, b) => a.density - b.density);
      const bestExit = exits[0];
      actionEl.textContent = bestExit ? `Evacuate via ${bestExit.name}` : 'Follow Staff Exit Instructions';
      reasonEl.textContent = 'Emergency mode active. Interior facilities are blocked; direct all foot traffic to open gates.';
    } else if (simulator.status === 'idle') {
      actionEl.textContent = best ? `Clearest Zone: ${best.name}` : 'Baseline Ready';
      reasonEl.textContent = 'Simulation is idle. Press Start to run live density shifts and trend forecasts.';
    } else {
      actionEl.textContent = best
        ? `${analysis.isIncreasing ? 'Proactive Move' : 'Best Area'}: ${best.name} (${Math.round(best.density * 100)}%)`
        : 'Flow Balanced';
      reasonEl.textContent = worst
        ? `${analysis.message} Avoid ${worst.name} (${Math.round(worst.density * 100)}%).`
        : analysis.message;
    }

    listEl.textContent = '';
    const items = [];
    if (!isEmergency) {
      const shortestWait = [...state.waitTimes].sort((a, b) => a.time - b.time)[0];
      if (shortestWait) items.push(`Shortest facility wait: ${shortestWait.name} (${shortestWait.time}m sim)`);
      items.push(`Trend: ${analysis.message} (${Math.round(analysis.confidence * 100)}% conf.)`);
      if (worst && worst.density >= 0.75) {
        items.push(`Monitor ${worst.name} — high density (${Math.round(worst.density * 100)}%)`);
      }
    } else {
      items.push('Do not direct attendees to Food Court or Restrooms N');
      items.push('Use Optimal Route Finder to inspect evacuation paths');
    }

    items.forEach((msg) => {
      const li = document.createElement('li');
      li.className = 'sug-item';
      li.textContent = msg;
      listEl.appendChild(li);
    });
  }

  function renderTimeline() {
    if (!timelineList) return;
    timelineList.textContent = '';
    if (timelineCount) timelineCount.textContent = String(simulator.eventLog.length);

    simulator.eventLog.forEach((entry) => {
      const li = document.createElement('li');
      li.className = `timeline-item sev-${entry.severity}`;

      const time = document.createElement('span');
      time.className = 'timeline-time';
      time.textContent = formatClock(entry.timestamp);

      const msg = document.createElement('span');
      msg.className = 'timeline-msg';
      msg.textContent = entry.message;

      li.append(time, msg);
      timelineList.appendChild(li);
    });
  }

  function updateDensityChart(history, forecast) {
    if (!densityChart) return;
    const series = buildDensitySeries(history, forecast || []);
    densityChart.data.labels = series.labels;
    densityChart.data.datasets[0].data = series.historicalData;
    densityChart.data.datasets[1].data = series.forecastData;
    densityChart.data.datasets[2].data = series.upperData;
    densityChart.data.datasets[3].data = series.lowerData;
    densityChart.update('none');
  }

  // ── Route & 3D Digital Twin Mode Controls
  const btnHeatmap = document.getElementById('btn-heatmap');
  const btnRouting = document.getElementById('btn-routing');
  const btnView3D = document.getElementById('btn-view-3d');
  const stadium3DRoot = document.getElementById('stadium-3d-root');
  const stadiumSvg = document.getElementById('stadium-svg');
  const routeBadge = document.getElementById('route-mode-badge');
  const btnClearRoute = document.getElementById('btn-clear-route');
  const mapBackBtn = document.getElementById('map-back-btn');
  const findRouteBtn = document.getElementById('find-route-btn');
  const routeMeta = document.getElementById('route-meta');

  let stadium3DHandle = null;
  let view3DActive = false;
  let lastRouteState = null;

  async function enable3DMode() {
    if (!stadium3DRoot) return;
    view3DActive = true;
    btnView3D?.classList.add('active');
    btnView3D?.setAttribute('aria-pressed', 'true');
    btnHeatmap?.classList.remove('active');
    btnHeatmap?.setAttribute('aria-pressed', 'false');
    stadium3DRoot.classList.remove('hidden');
    stadiumSvg?.classList.add('hidden');

    if (!stadium3DHandle) {
      try {
        const mod = await import('./mountStadium3D.tsx');
        stadium3DHandle = mod.mountStadium3D(stadium3DRoot, {
          onFallbackTo2D: () => disable3DMode(),
          onInspectZone: (zoneId) => heatmap.openSidebar(zoneId),
        });
        if (lastRouteState) {
          stadium3DHandle.setRoute(lastRouteState.pathIds, lastRouteState.entersBlocked);
        }
      } catch (err) {
        console.error('[Stadium3D] Failed to load 3D module:', err);
        showAlertBanner('3D view could not be loaded. Staying on 2D Digital Twin.');
        disable3DMode();
      }
    }
  }

  function disable3DMode() {
    view3DActive = false;
    btnView3D?.classList.remove('active');
    btnView3D?.setAttribute('aria-pressed', 'false');
    stadium3DRoot?.classList.add('hidden');
    stadiumSvg?.classList.remove('hidden');
    if (!btnRouting?.classList.contains('active')) {
      btnHeatmap?.classList.add('active');
      btnHeatmap?.setAttribute('aria-pressed', 'true');
    }
  }

  function disableRouteMode() {
    lastRouteState = null;
    stadium3DHandle?.clearRoute();
    if (!view3DActive) {
      btnHeatmap?.classList.add('active');
      btnHeatmap?.setAttribute('aria-pressed', 'true');
    }
    btnRouting?.classList.remove('active');
    btnRouting?.setAttribute('aria-pressed', 'false');
    document.getElementById('heatmap-layer')?.classList.remove('heatmap-dimmed');
    document.getElementById('route-layer')?.classList.add('hidden');
    routeBadge?.classList.add('hidden');
    btnClearRoute?.classList.add('hidden');
    mapBackBtn?.classList.add('hidden');
    routeMeta?.classList.add('hidden');
    document.getElementById('route-explanation')?.classList.add('hidden');
    document.getElementById('route-metrics')?.classList.add('hidden');
    routing.clear();
  }

  function enableRouteMode() {
    btnRouting?.classList.add('active');
    btnRouting?.setAttribute('aria-pressed', 'true');
    if (!view3DActive) {
      btnHeatmap?.classList.remove('active');
      btnHeatmap?.setAttribute('aria-pressed', 'false');
    }
    document.getElementById('heatmap-layer')?.classList.add('heatmap-dimmed');
    document.getElementById('route-layer')?.classList.remove('hidden');
    routeBadge?.classList.remove('hidden');
    btnClearRoute?.classList.remove('hidden');
    mapBackBtn?.classList.remove('hidden');
  }

  function populateRouteDropdowns() {
    const startSel = document.getElementById('route-start');
    const endSel = document.getElementById('route-end');
    if (!startSel || !endSel) return;

    const prevStart = startSel.value;
    const prevEnd = endSel.value;
    const buildOptions = (sel, placeholder) => {
      sel.textContent = '';
      const def = document.createElement('option');
      def.value = '';
      def.disabled = true;
      def.selected = true;
      def.textContent = placeholder;
      sel.appendChild(def);
      simulator.state.zones.forEach((zone) => {
        const opt = document.createElement('option');
        opt.value = zone.id;
        opt.textContent = zone.name;
        sel.appendChild(opt);
      });
    };

    buildOptions(startSel, 'Select origin');
    buildOptions(endSel, 'Select destination');
    if (prevStart) startSel.value = prevStart;
    if (prevEnd) endSel.value = prevEnd;
  }

  btnHeatmap?.addEventListener('click', () => {
    disable3DMode();
    disableRouteMode();
  });
  btnRouting?.addEventListener('click', () => {
    disable3DMode();
    enableRouteMode();
  });
  btnView3D?.addEventListener('click', () => enable3DMode());
  btnClearRoute?.addEventListener('click', disableRouteMode);
  mapBackBtn?.addEventListener('click', disableRouteMode);

  findRouteBtn?.addEventListener('click', () => {
    const start = document.getElementById('route-start')?.value;
    const end = document.getElementById('route-end')?.value;
    if (!start || !end) {
      showAlertBanner('Select both an origin and destination.');
      return;
    }
    if (start === end) {
      showAlertBanner('Origin and destination must be different zones.');
      return;
    }

    enableRouteMode();
    const perfTrace = firebaseService.startPerformanceTrace('route_calculation');
    const t0 = performance.now();
    const meta = routing.showRoute(start, end);
    const t1 = performance.now();
    if (perfTrace) perfTrace.stop();

    if (!meta || !meta.pathIds || meta.pathIds.length < 2) {
      showAlertBanner('No valid route available between those locations.');
      return;
    }

    lastRouteState = { pathIds: meta.pathIds, entersBlocked: meta.entersBlocked };
    stadium3DHandle?.setRoute(meta.pathIds, meta.entersBlocked);

    firebaseService.logAnalyticsEvent('route_calculated', {
      start,
      end,
      calc_time_ms: Math.round(t1 - t0),
      is_emergency: simulator.mode === 'emergency',
    });

    const expEl = document.getElementById('route-explanation');
    const expText = document.getElementById('route-explanation-text');
    if (expEl && expText) {
      const analysis = CongestionPredictor.getTrendAnalysis(simulator.state.historicalDensity);
      const pathZones = meta.pathIds.filter((id) => routing.nodes[id]?.isZone);
      if (meta.entersBlocked) {
        expText.textContent = 'Warning: no completely unblocked path exists. Follow venue staff instructions.';
      } else if (simulator.mode === 'emergency') {
        expText.textContent = 'Emergency routing active: non-exit interior zones penalized; blocked facilities avoided.';
      } else if (pathZones.some((id) => (simulator.state.zones.find((z) => z.id === id)?.density || 0) >= RISK_THRESHOLD)) {
        expText.textContent = 'Direct path chosen — balances walking distance against current zone density.';
      } else if (analysis.isIncreasing) {
        expText.textContent = 'Proactive reroute avoids zones with rising congestion trends.';
      } else {
        expText.textContent = 'Lowest-weight path selected across clear walkways using non-negative Dijkstra.';
      }
      expEl.classList.remove('hidden');
    }

    const metricsEl = document.getElementById('route-metrics');
    if (metricsEl) {
      const analysis = CongestionPredictor.getTrendAnalysis(simulator.state.historicalDensity);
      const highZones = simulator.state.zones.filter((z) => z.density > 0.6);
      const avoided = highZones.filter((z) => !meta.pathIds.includes(z.id)).length;
      document.getElementById('metric-route-time').textContent = `${(t1 - t0).toFixed(1)}ms`;
      document.getElementById('metric-confidence').textContent = `${Math.round(analysis.confidence * 100)}%`;
      document.getElementById('metric-zones-skip').textContent = String(avoided);
      metricsEl.classList.remove('hidden');
    }

    if (routeMeta) {
      document.getElementById('route-eta').textContent = `~${meta.minutes} min`;
      routeMeta.classList.remove('hidden');
    }
  });

  // ── Explicit User Controls (Start / Pause / Reset / Scenario / Venue / Data Source)
  btnStart?.addEventListener('click', () => simulator.startSimulation());
  btnPause?.addEventListener('click', () => simulator.pauseSimulation());
  btnReset?.addEventListener('click', () => {
    simulator.reset();
    routeCache.clear();
    disableRouteMode();
    if (scenarioSelect) scenarioSelect.value = 'normal';
  });

  venueSelect?.addEventListener('change', (e) => {
    simulator.setVenue(e.target.value);
    routeCache.clear();
    disableRouteMode();
    if (scenarioSelect) scenarioSelect.value = 'normal';
    if (twinTitle) twinTitle.textContent = `${simulator.currentVenue.name} — Digital Twin`;
    populateRouteDropdowns();
  });

  sourceSelect?.addEventListener('change', (e) => {
    const selected = DATA_SOURCES[e.target.value];
    simulator.setDataSource(e.target.value);
    updateSourceBanner(selected);
  });

  scenarioSelect?.addEventListener('change', (e) => {
    routeCache.clear();
    simulator.simulateScenario(e.target.value);
  });

  emergencyBtn?.addEventListener('click', () => {
    const nextMode = simulator.mode === 'emergency' ? 'normal' : 'emergency';
    routeCache.clear();
    simulator.simulateScenario(nextMode);
    if (scenarioSelect) scenarioSelect.value = nextMode;
    firebaseService.logAnalyticsEvent('emergency_mode_toggled', { active: nextMode === 'emergency' });
  });

  // ── Simulator Event Subscriptions
  simulator.on('simulation:status', (status) => updateSimulationControls(status));
  simulator.on('event:log', () => renderTimeline());

  simulator.on('mode:changed', (mode) => {
    const isEmergency = mode === 'emergency';
    emergencyBanner?.classList.toggle('hidden', !isEmergency);
    if (emergencyBtn) {
      emergencyBtn.classList.toggle('emergency-active', isEmergency);
      emergencyBtn.textContent = isEmergency ? 'End Emergency' : 'Emergency Mode';
    }
    heatmap.update(simulator.state.zones);
    updateRecommendations(simulator.state);
  });

  simulator.on('update:heatmap', (zones) => {
    heatmap.update(zones);
    updateKPIs(zones);
    updateRecommendations(simulator.state);

    // Throttled opt-in persistence only when user explicitly enables Firebase writes
    if (simulator.isRunning) {
      firebaseService.saveCrowdData(zones);
      firebaseService.triggerAlertIfHighDensity(zones);
    }
  });

  simulator.on('update:waitTimes', (times) => {
    waitTimes.update(times);
    updateRecommendations(simulator.state);
  });

  simulator.on('update:predictions', async (history) => {
    const analysis = await CongestionPredictor.getAnalysis(history, simulator.state.zones);
    refreshServiceHealth(analysis.source);
    updateDensityChart(history, analysis.forecast);
    if (simulator.isRunning && analysis.isIncreasing && analysis.confidence > 0.6) {
      firebaseService.logPrediction(analysis);
    }
  });

  simulator.on('alert', (msg) => {
    showAlertBanner(msg);
    const warningLayer = document.getElementById('warning-layer');
    if (!warningLayer) return;
    const matchZone = simulator.state.zones.find((z) => msg.includes(z.name));
    if (matchZone && routing.nodes[matchZone.id]) {
      const p = routing.nodes[matchZone.id];
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      icon.setAttribute('x', p.x);
      icon.setAttribute('y', p.y - 38);
      icon.setAttribute('text-anchor', 'middle');
      icon.setAttribute('font-size', '20');
      icon.textContent = '⚠';
      warningLayer.appendChild(icon);
      setTimeout(() => {
        if (warningLayer.contains(icon)) warningLayer.removeChild(icon);
      }, 5000);
    }
  });

  // ── Initial Static Baseline Paint (NO simulation started!)
  if (twinTitle) twinTitle.textContent = `${simulator.currentVenue.name} — Digital Twin`;
  populateRouteDropdowns();
  heatmap.update(simulator.state.zones);
  waitTimes.update(simulator.state.waitTimes);
  updateKPIs(simulator.state.zones);
  updateRecommendations(simulator.state);
  updateSimulationControls(simulator.status);
  updateSourceBanner(DATA_SOURCES[simulator.dataSource]);
  renderTimeline();
  refreshServiceHealth('local_wrc');

  // Firebase Auth check (non-blocking; degrades cleanly when unconfigured)
  onAuthChanged(() => {
    refreshServiceHealth('local_wrc');
    updateSourceBanner(DATA_SOURCES[simulator.dataSource]);
  });
  await initAuth();
});
