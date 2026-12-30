import Chart from 'chart.js/auto';
import { simulator } from './simulation/simulator.js';
import { CongestionPredictor } from './ai/predictor.js';
import { firebaseService } from './services/firebaseService.js';

const RISK_THRESHOLD = 0.75;

function formatTime(iso = null) {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
}

function barColor(density) {
  if (density >= 0.75) return '#ef4444';
  if (density >= 0.45) return '#f59e0b';
  return '#10b981';
}

function buildChartSeries(history, forecast) {
  const histLen = history.length;
  const labels = history.map((_, i) => (i === histLen - 1 ? 'Now' : `-${(histLen - 1 - i) * 3}s`));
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

document.addEventListener('DOMContentLoaded', () => {
  const btnStart = document.getElementById('admin-btn-start');
  const btnPause = document.getElementById('admin-btn-pause');
  const btnReset = document.getElementById('admin-btn-reset');
  const scenarioSelect = document.getElementById('admin-scenario-select');
  const statusPill = document.getElementById('admin-sim-status');
  const statusText = document.getElementById('admin-sim-status-text');

  const kpiAttendance = document.getElementById('kpi-attendance');
  const kpiMode = document.getElementById('kpi-mode');
  const kpiDensity = document.getElementById('kpi-density');
  const kpiDensityLabel = document.getElementById('kpi-density-label');
  const kpiSafety = document.getElementById('kpi-safety');
  const kpiTrendMsg = document.getElementById('kpi-trend-msg');
  const kpiAlerts = document.getElementById('kpi-alerts');
  const kpiAlertSub = document.getElementById('kpi-alert-sub');
  const kpiRiskZones = document.getElementById('kpi-risk-zones');
  const kpiEngineLabel = document.getElementById('kpi-engine-label');
  const engineChip = document.getElementById('admin-engine-chip');
  const zoneTableBody = document.getElementById('zone-table-body');
  const alertsList = document.getElementById('alerts-list');
  const btnClearAcked = document.getElementById('btn-clear-acked');
  const integrationGrid = document.getElementById('integration-grid');

  // Managed alert items (created ONLY from real simulator alerts/events — zero fakes!)
  let managedAlerts = [];
  let alertSeq = 0;

  // Charts
  const predCanvas = document.getElementById('predictionChart');
  const barCanvas = document.getElementById('adminZoneBarChart');
  let predictionChart = null;
  let zoneBarChart = null;

  if (predCanvas) {
    const initSeries = buildChartSeries(
      simulator.state.historicalDensity,
      CongestionPredictor.forecast(simulator.state.historicalDensity, 3)
    );
    predictionChart = new Chart(predCanvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: initSeries.labels,
        datasets: [
          {
            label: 'Observed Avg (sim)',
            data: initSeries.historicalData,
            borderColor: '#3b82f6',
            backgroundColor: 'rgba(59,130,246,0.12)',
            borderWidth: 2,
            pointRadius: 3,
            fill: true,
            tension: 0.35,
          },
          {
            label: 'Forecast (WRC)',
            data: initSeries.forecastData,
            borderColor: '#22d3ee',
            borderDash: [5, 5],
            borderWidth: 2,
            pointRadius: 3,
            fill: false,
            tension: 0.35,
          },
          {
            label: 'Upper',
            data: initSeries.upperData,
            borderColor: 'rgba(34,211,238,0.22)',
            borderDash: [2, 3],
            borderWidth: 1,
            pointRadius: 0,
            fill: false,
            tension: 0.35,
          },
          {
            label: 'Lower',
            data: initSeries.lowerData,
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
              boxWidth: 12,
              font: { size: 11 },
            },
          },
        },
      },
    });
  }

  if (barCanvas) {
    zoneBarChart = new Chart(barCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: simulator.state.zones.map((z) => z.name),
        datasets: [
          {
            label: 'Density %',
            data: simulator.state.zones.map((z) => Math.round(z.density * 100)),
            backgroundColor: simulator.state.zones.map((z) => barColor(z.density)),
            borderRadius: 6,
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
            max: 100,
            ticks: { color: '#64748b', callback: (v) => `${v}%` },
            grid: { color: 'rgba(148,163,184,0.08)' },
          },
          x: {
            ticks: { color: '#cbd5e1', font: { size: 11 } },
            grid: { display: false },
          },
        },
        plugins: { legend: { display: false } },
      },
    });
  }

  function updateSimControls(status) {
    if (statusPill) statusPill.className = `sim-status status-${status}`;
    if (statusText) statusText.textContent = status.toUpperCase();
    if (btnStart) {
      btnStart.disabled = status === 'running';
      btnStart.textContent = status === 'paused' ? '▶ Resume' : '▶ Start';
    }
    if (btnPause) btnPause.disabled = status !== 'running';
  }

  function renderZoneTable(zones) {
    if (!zoneTableBody) return;
    zoneTableBody.textContent = '';

    zones.forEach((zone) => {
      const tr = document.createElement('tr');
      const pct = Math.round(zone.density * 100);
      const history = simulator.state.zoneHistories?.[zone.id] || simulator.state.historicalDensity;
      const trend = CongestionPredictor.getTrendAnalysis(history);
      const isBlocked = simulator.mode === 'emergency' && simulator.blockedZones.has(zone.id);

      const tdName = document.createElement('td');
      tdName.textContent = zone.name;
      tdName.className = 'cell-strong';

      const tdType = document.createElement('td');
      tdType.textContent = zone.type || 'zone';
      tdType.className = 'cell-muted';

      const tdDensity = document.createElement('td');
      tdDensity.textContent = isBlocked ? 'CLOSED' : `${pct}%`;
      tdDensity.className = 'mono';

      const tdBar = document.createElement('td');
      const barBg = document.createElement('div');
      barBg.className = 'inline-bar';
      const barFill = document.createElement('div');
      barFill.className = 'inline-bar-fill';
      barFill.style.width = `${pct}%`;
      barFill.style.background = isBlocked ? '#64748b' : barColor(zone.density);
      barBg.appendChild(barFill);
      tdBar.appendChild(barBg);

      const tdTrend = document.createElement('td');
      tdTrend.textContent = trend.message;
      tdTrend.className = 'cell-muted';

      const tdStatus = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'badge';
      if (isBlocked) {
        badge.classList.add('badge-danger');
        badge.textContent = 'BLOCKED';
      } else if (zone.density >= 0.85) {
        badge.classList.add('badge-danger');
        badge.textContent = 'CRITICAL';
      } else if (zone.density >= 0.75) {
        badge.classList.add('badge-danger');
        badge.textContent = 'HIGH';
      } else if (zone.density >= 0.45) {
        badge.classList.add('badge-warning');
        badge.textContent = 'MODERATE';
      } else {
        badge.classList.add('badge-ok');
        badge.textContent = 'CLEAR';
      }
      tdStatus.appendChild(badge);

      tr.append(tdName, tdType, tdDensity, tdBar, tdTrend, tdStatus);
      zoneTableBody.appendChild(tr);
    });
  }

  function renderAlerts() {
    if (!alertsList) return;
    alertsList.textContent = '';

    const openCount = managedAlerts.filter((a) => !a.acknowledged).length;
    if (kpiAlerts) {
      kpiAlerts.textContent = String(openCount);
      kpiAlerts.className = `kpi-value mono ${openCount > 0 ? 'text-danger' : 'text-success'}`;
    }
    if (kpiAlertSub) {
      kpiAlertSub.textContent =
        openCount > 0 ? `${openCount} unacknowledged alert${openCount > 1 ? 's' : ''}` : 'No unacknowledged alerts';
    }

    if (managedAlerts.length === 0) {
      const li = document.createElement('li');
      li.className = 'admin-alert-empty';
      li.textContent = 'No alerts recorded yet. Start the simulation or trigger a scenario to generate real threshold events.';
      alertsList.appendChild(li);
      return;
    }

    managedAlerts.forEach((alert) => {
      const li = document.createElement('li');
      li.className = `admin-alert-item ${alert.acknowledged ? 'is-acked' : ''}`;

      const info = document.createElement('div');
      const time = document.createElement('span');
      time.className = 'timeline-time';
      time.textContent = formatTime(alert.timestamp);
      const msg = document.createElement('p');
      msg.className = 'admin-alert-msg';
      msg.textContent = alert.message;
      info.append(time, msg);

      const ackBtn = document.createElement('button');
      ackBtn.type = 'button';
      ackBtn.className = 'ack-btn';
      ackBtn.disabled = alert.acknowledged;
      ackBtn.textContent = alert.acknowledged ? 'Ack’d' : 'Acknowledge';
      ackBtn.addEventListener('click', () => {
        alert.acknowledged = true;
        renderAlerts();
      });

      li.append(info, ackBtn);
      alertsList.appendChild(li);
    });
  }

  function renderIntegrations(predictionSource = 'local_wrc') {
    if (!integrationGrid) return;
    integrationGrid.textContent = '';

    const fb = firebaseService.getStatus();
    const cards = [
      {
        name: 'Demo Simulator',
        status: simulator.status.toUpperCase(),
        active: simulator.isRunning,
        detail: 'Manual Start / Pause / Reset synthetic stream.',
      },
      {
        name: 'Local WRC Forecasting',
        status: 'READY',
        active: true,
        detail: 'Damped 3-step trend projection with MAD uncertainty bounds.',
      },
      {
        name: 'Vertex AI Proxy',
        status: predictionSource === 'vertex_ai' ? 'CONNECTED' : 'NOT CONFIGURED',
        active: predictionSource === 'vertex_ai',
        detail: 'Server-side /api/predict returns 503 when GCP env vars are unset.',
      },
      {
        name: 'Firebase Firestore',
        status: fb.connected ? (fb.writesEnabled ? 'RW ENABLED' : 'READ-ONLY') : 'NOT CONFIGURED',
        active: fb.connected,
        detail: fb.connected ? `Project: ${fb.projectId}` : 'Missing VITE_FIREBASE_* env vars.',
      },
      {
        name: 'Firebase Auth',
        status: fb.authenticated ? 'ANONYMOUS OK' : 'OFFLINE',
        active: fb.authenticated,
        detail: 'Anonymous session token used for demo audit tagging.',
      },
      {
        name: 'Real Stadium Sensors',
        status: 'NOT INTEGRATED',
        active: false,
        detail: 'No hardware turnstiles or CV camera feeds attached.',
      },
    ];

    cards.forEach((c) => {
      const card = document.createElement('div');
      card.className = 'integration-card';

      const top = document.createElement('div');
      top.className = 'integration-top';
      const name = document.createElement('strong');
      name.textContent = c.name;
      const pill = document.createElement('span');
      pill.className = `badge ${c.active ? 'badge-ok' : 'badge-neutral'}`;
      pill.textContent = c.status;
      top.append(name, pill);

      const desc = document.createElement('p');
      desc.textContent = c.detail;

      card.append(top, desc);
      integrationGrid.appendChild(card);
    });
  }

  function updateKPIs() {
    const zones = simulator.state.zones;
    const avg = zones.reduce((s, z) => s + z.density, 0) / (zones.length || 1);
    const safetyPct = Math.round((1 - avg) * 100);
    const riskCount = zones.filter((z) => {
      if (z.density >= RISK_THRESHOLD) return true;
      const h = simulator.state.zoneHistories?.[z.id] || simulator.state.historicalDensity;
      return CongestionPredictor.forecast(h, 3).some((pt) => pt.predictedDensity >= RISK_THRESHOLD);
    }).length;

    if (kpiAttendance) kpiAttendance.textContent = simulator.state.attendance.toLocaleString();
    if (kpiMode) kpiMode.textContent = `Mode: ${simulator.mode.charAt(0).toUpperCase() + simulator.mode.slice(1)}`;
    if (kpiDensity) kpiDensity.textContent = `${Math.round(avg * 100)}%`;
    if (kpiDensityLabel) {
      kpiDensityLabel.textContent = avg >= 0.75 ? 'High load' : avg >= 0.45 ? 'Moderate load' : 'Clear flow';
    }
    if (kpiSafety) {
      kpiSafety.textContent = `${safetyPct}%`;
      kpiSafety.className = `kpi-value mono ${safetyPct >= 60 ? 'text-success' : safetyPct >= 35 ? 'text-warning' : 'text-danger'}`;
    }
    if (kpiRiskZones) {
      kpiRiskZones.textContent = String(riskCount);
      kpiRiskZones.className = `kpi-value mono ${riskCount >= 3 ? 'text-danger' : riskCount > 0 ? 'text-warning' : 'text-success'}`;
    }

    renderZoneTable(zones);
    if (zoneBarChart) {
      zoneBarChart.data.datasets[0].data = zones.map((z) => Math.round(z.density * 100));
      zoneBarChart.data.datasets[0].backgroundColor = zones.map((z) => barColor(z.density));
      zoneBarChart.update('none');
    }
  }

  async function refreshPredictions(history) {
    const analysis = await CongestionPredictor.getAnalysis(history, simulator.state.zones);
    const isVertex = analysis.source === 'vertex_ai';
    if (kpiTrendMsg) kpiTrendMsg.textContent = `${analysis.message} (${Math.round(analysis.confidence * 100)}%)`;
    if (kpiEngineLabel) kpiEngineLabel.textContent = `Engine: ${isVertex ? 'Vertex AI' : 'Local WRC'}`;
    if (engineChip) engineChip.textContent = isVertex ? 'Vertex AI' : 'Local WRC';
    renderIntegrations(analysis.source);

    if (predictionChart) {
      const series = buildChartSeries(history, analysis.forecast || []);
      predictionChart.data.labels = series.labels;
      predictionChart.data.datasets[0].data = series.historicalData;
      predictionChart.data.datasets[1].data = series.forecastData;
      predictionChart.data.datasets[2].data = series.upperData;
      predictionChart.data.datasets[3].data = series.lowerData;
      predictionChart.update('none');
    }
  }

  // Controls
  btnStart?.addEventListener('click', () => simulator.startSimulation());
  btnPause?.addEventListener('click', () => simulator.pauseSimulation());
  btnReset?.addEventListener('click', () => {
    simulator.reset();
    managedAlerts = [];
    if (scenarioSelect) scenarioSelect.value = 'normal';
    renderAlerts();
  });
  scenarioSelect?.addEventListener('change', (e) => {
    simulator.simulateScenario(e.target.value);
  });
  btnClearAcked?.addEventListener('click', () => {
    managedAlerts = managedAlerts.filter((a) => !a.acknowledged);
    renderAlerts();
  });

  // Subscriptions
  simulator.on('simulation:status', (s) => {
    updateSimControls(s);
    renderIntegrations('local_wrc');
  });
  simulator.on('update:heatmap', () => updateKPIs());
  simulator.on('mode:changed', () => updateKPIs());
  simulator.on('update:predictions', (h) => refreshPredictions(h));
  simulator.on('alert', (msg) => {
    managedAlerts.unshift({
      id: ++alertSeq,
      timestamp: new Date().toISOString(),
      message: msg,
      acknowledged: false,
    });
    if (managedAlerts.length > 20) managedAlerts.pop();
    renderAlerts();
  });

  // Initial baseline paint (no auto-start!)
  updateSimControls(simulator.status);
  updateKPIs();
  renderAlerts();
  renderIntegrations('local_wrc');
  refreshPredictions(simulator.state.historicalDensity);
});
