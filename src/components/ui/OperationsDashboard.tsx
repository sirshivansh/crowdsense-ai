import { useEffect, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Brain,
  LayoutDashboard,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Route,
  Settings,
  ShieldAlert,
  Utensils,
} from 'lucide-react';
import { DATA_SOURCES, SCENARIOS, VENUES, useCrowdStore, type ScenarioId } from '../../store/useCrowdStore';
import { DashboardTab, useScrollStore } from '../../store/useScrollStore';
import { getDensityColor, getDensityLabel } from '../../stadium/constants';
import { StadiumFallback2D } from './StadiumFallback2D';
import { SeatPlannerPanel } from './SeatPlannerPanel';

const NAV_ITEMS: Array<{ id: DashboardTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'twin', label: 'Stadium Twin', icon: MapIcon },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'alerts', label: 'Alerts', icon: AlertTriangle },
  { id: 'predictions', label: 'AI Predictions', icon: Brain },
  { id: 'facilities', label: 'Facilities', icon: Utensils },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function downloadBlob(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function OperationsDashboard() {
  const activeTab = useScrollStore((s) => s.activeDashTab);
  const setActiveTab = useScrollStore((s) => s.setActiveDashTab);
  const theme = useScrollStore((s) => s.theme);
  const toggleTheme = useScrollStore((s) => s.toggleTheme);
  const scrollToScene = useScrollStore((s) => s.scrollToScene);
  const setFreeOrbit = useScrollStore((s) => s.setFreeOrbit);

  const venueId = useCrowdStore((s) => s.venueId);
  const venueName = useCrowdStore((s) => s.venueName);
  const capacity = useCrowdStore((s) => s.capacity);
  const attendance = useCrowdStore((s) => s.attendance);
  const zones = useCrowdStore((s) => s.zones);
  const waitTimes = useCrowdStore((s) => s.waitTimes);
  const historicalDensity = useCrowdStore((s) => s.historicalDensity);
  const prediction = useCrowdStore((s) => s.prediction);
  const status = useCrowdStore((s) => s.status);
  const mode = useCrowdStore((s) => s.mode);
  const simSeed = useCrowdStore((s) => s.simSeed);
  const dataSource = useCrowdStore((s) => s.dataSource);
  const blockedZones = useCrowdStore((s) => s.blockedZones);
  const managedAlerts = useCrowdStore((s) => s.managedAlerts);
  const eventLog = useCrowdStore((s) => s.eventLog);
  const activeRoute = useCrowdStore((s) => s.activeRoute);
  const firebaseStatus = useCrowdStore((s) => s.firebaseStatus);
  const savedPlans = useCrowdStore((s) => s.savedPlans);
  const operatorNotes = useCrowdStore((s) => s.operatorNotes);

  const startSimulation = useCrowdStore((s) => s.startSimulation);
  const pauseSimulation = useCrowdStore((s) => s.pauseSimulation);
  const resetSimulation = useCrowdStore((s) => s.resetSimulation);
  const setVenue = useCrowdStore((s) => s.setVenue);
  const setScenario = useCrowdStore((s) => s.setScenario);
  const setSimSeed = useCrowdStore((s) => s.setSimSeed);
  const toggleEmergency = useCrowdStore((s) => s.toggleEmergency);
  const toggleZoneBlocked = useCrowdStore((s) => s.toggleZoneBlocked);
  const setDataSource = useCrowdStore((s) => s.setDataSource);
  const plotRoute = useCrowdStore((s) => s.plotRoute);
  const clearRoute = useCrowdStore((s) => s.clearRoute);
  const acknowledgeAlert = useCrowdStore((s) => s.acknowledgeAlert);
  const acknowledgeAllAlerts = useCrowdStore((s) => s.acknowledgeAllAlerts);
  const clearAckedAlerts = useCrowdStore((s) => s.clearAckedAlerts);
  const exportAlertsJson = useCrowdStore((s) => s.exportAlertsJson);
  const exportAlertsCsv = useCrowdStore((s) => s.exportAlertsCsv);
  const addOperatorNote = useCrowdStore((s) => s.addOperatorNote);

  const [routeStart, setRouteStart] = useState('section_101');
  const [routeEnd, setRouteEnd] = useState('gate_a');
  const [noteDraft, setNoteDraft] = useState('');

  const barCanvasRef = useRef<HTMLCanvasElement>(null);
  const lineCanvasRef = useRef<HTMLCanvasElement>(null);
  const barChartRef = useRef<Chart | null>(null);
  const lineChartRef = useRef<Chart | null>(null);

  const isDark = theme === 'dark';
  const isEmergency = mode === 'emergency';
  const blockedSet = new Set(blockedZones);
  const avgDensity = zones.reduce((s, z) => s + z.density, 0) / (zones.length || 1);
  const safetyScore = Math.round((1 - avgDensity) * 100);
  const openAlerts = managedAlerts.filter((a) => !a.acknowledged).length;

  useEffect(() => {
    if (!barCanvasRef.current) return;
    if (barChartRef.current) {
      barChartRef.current.destroy();
      barChartRef.current = null;
    }
    const tickColor = isDark ? '#91a0b8' : '#475569';
    const gridColor = isDark ? 'rgba(148,163,184,0.09)' : 'rgba(15,23,42,0.08)';
    barChartRef.current = new Chart(barCanvasRef.current.getContext('2d')!, {
      type: 'bar',
      data: {
        labels: zones.map((z) => z.name),
        datasets: [
          {
            label: 'Density %',
            data: zones.map((z) => Math.round(z.density * 100)),
            backgroundColor: zones.map((z) => getDensityColor(z.density, blockedSet.has(z.id))),
            borderRadius: 3,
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
            ticks: { color: tickColor, callback: (v) => `${v}%`, font: { family: 'JetBrains Mono', size: 10 } },
            grid: { color: gridColor },
          },
          x: {
            ticks: { color: tickColor, font: { family: 'Plus Jakarta Sans', size: 10 } },
            grid: { display: false },
          },
        },
        plugins: { legend: { display: false } },
      },
    });
    return () => {
      barChartRef.current?.destroy();
      barChartRef.current = null;
    };
  }, [isDark, activeTab, zones, blockedZones]);

  useEffect(() => {
    if (!lineCanvasRef.current) return;
    if (lineChartRef.current) {
      lineChartRef.current.destroy();
      lineChartRef.current = null;
    }
    const forecast = prediction.forecast || [];
    const histLen = historicalDensity.length;
    const labels = historicalDensity.map((_, i) => (i === histLen - 1 ? 'Now' : `-${(histLen - 1 - i) * 3}s`));
    forecast.forEach((pt) => labels.push(`+${pt.step * 3}s`));

    const histSeries = historicalDensity.concat(Array(forecast.length).fill(null));
    const lastVal = histLen > 0 ? historicalDensity[histLen - 1] : null;
    const foreSeries: Array<number | null> = Array(Math.max(0, histLen - 1)).fill(null);
    if (lastVal !== null) foreSeries.push(lastVal);
    forecast.forEach((pt) => foreSeries.push(pt.predictedDensity));

    const tickColor = isDark ? '#91a0b8' : '#475569';
    const gridColor = isDark ? 'rgba(148,163,184,0.09)' : 'rgba(15,23,42,0.08)';
    lineChartRef.current = new Chart(lineCanvasRef.current.getContext('2d')!, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Observed (Sim)',
            data: histSeries,
            borderColor: '#f5a623',
            backgroundColor: 'rgba(245,166,35,0.12)',
            borderWidth: 2,
            fill: true,
            tension: 0.3,
            pointRadius: 2.2,
          },
          {
            label: prediction.source === 'vertex_ai' ? 'Forecast (Vertex AI)' : 'Forecast (WRC)',
            data: foreSeries,
            borderColor: isDark ? '#2ce0e8' : '#0891b2',
            borderDash: [5, 5],
            borderWidth: 2,
            fill: false,
            tension: 0.3,
            pointRadius: 2.2,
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
            max: 1,
            ticks: { color: tickColor, callback: (v) => `${Math.round(Number(v) * 100)}%`, font: { family: 'JetBrains Mono', size: 10 } },
            grid: { color: gridColor },
          },
          x: {
            ticks: { color: tickColor, font: { family: 'JetBrains Mono', size: 10 } },
            grid: { color: gridColor },
          },
        },
        plugins: {
          legend: {
            labels: { color: tickColor, boxWidth: 10, font: { family: 'JetBrains Mono', size: 10 } },
          },
        },
      },
    });
    return () => {
      lineChartRef.current?.destroy();
      lineChartRef.current = null;
    };
  }, [isDark, activeTab, historicalDensity, prediction]);

  const showBar = activeTab === 'dashboard' || activeTab === 'analytics';
  const showLine = activeTab === 'dashboard' || activeTab === 'analytics' || activeTab === 'predictions';

  return (
    <section
      id="scene-dashboard"
      className="relative z-20 min-h-screen px-4 sm:px-6 lg:px-8 pt-20 pb-24"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        borderTop: '1px solid var(--border-subtle)',
      }}
      aria-label="Stadium Operations Command Center"
    >
      <div className="max-w-[1440px] mx-auto">
        {/* Honest Data-Source Banner */}
        <div
          className="mb-5 px-3.5 py-2 rounded-[4px] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono cs-surface"
          role="status"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-semibold uppercase tracking-wider" style={{ color: 'var(--accent-cyan)' }}>
              {DATA_SOURCES[dataSource]?.badge || 'SIMULATED DATA'}
            </span>
            <span style={{ color: 'var(--text-secondary)' }}>
              {DATA_SOURCES[dataSource]?.description}
            </span>
          </div>
          <span className="font-mono-num uppercase shrink-0" style={{ color: 'var(--text-muted)' }}>
            SIM: {status.toUpperCase()} · MODE: {mode.toUpperCase()}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[204px_1fr] gap-5 items-start">
          {/* Responsive Operations Navigation (wraps cleanly on <lg so nothing ever clips!) */}
          <nav
            className="cs-surface rounded-[4px] p-2 flex flex-wrap lg:flex-col gap-1"
            aria-label="Operations dashboard navigation"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className="px-2.5 py-2 rounded-[3px] text-xs font-medium flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-glow)' : 'transparent',
                    color: active ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                    borderLeft: active ? '2px solid var(--accent-cyan)' : '2px solid transparent',
                  }}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.id === 'alerts' && openAlerts > 0 && (
                    <span className="ml-auto font-mono-num text-[10px] font-bold" style={{ color: '#f2545b' }}>
                      {openAlerts}
                    </span>
                  )}
                </button>
              );
            })}
            <div className="hidden lg:block my-1.5 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
            <a
              href="/admin.html"
              className="px-2.5 py-2 rounded-[3px] text-xs font-medium flex items-center gap-2 whitespace-nowrap"
              style={{ color: 'var(--text-muted)' }}
            >
              <Activity size={14} aria-hidden="true" />
              <span>Legacy Ops Admin</span>
            </a>
          </nav>

          {/* Main Dashboard Content */}
          <div className="space-y-5 min-w-0">
            {/* Header + Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  07 // Operations Command Center
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight truncate">
                  {venueName} Operations
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={venueId}
                  onChange={(e) => setVenue(e.target.value)}
                  className="px-2.5 py-1.5 rounded-[4px] text-xs font-medium cs-surface-alt cursor-pointer"
                  aria-label="Select stadium venue"
                >
                  {VENUES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <select
                  value={mode}
                  onChange={(e) => setScenario(e.target.value as ScenarioId)}
                  className="px-2.5 py-1.5 rounded-[4px] text-xs font-medium cs-surface-alt cursor-pointer"
                  aria-label="Select simulation scenario"
                >
                  {SCENARIOS.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={999999}
                  value={simSeed}
                  onChange={(e) => setSimSeed(Number(e.target.value) || 2026)}
                  className="w-[74px] px-2 py-1.5 rounded-[4px] text-xs font-mono cs-surface-alt"
                  title="Deterministic replay seed"
                  aria-label="Simulation replay seed"
                />
                <button
                  type="button"
                  onClick={status === 'running' ? pauseSimulation : startSimulation}
                  className="px-3 py-1.5 rounded-[4px] text-[11px] font-mono uppercase font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: status === 'running' ? '#c98212' : 'var(--accent-primary)' }}
                >
                  {status === 'running' ? <Pause size={12} /> : <Play size={12} />}
                  <span>{status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : 'Start Sim'}</span>
                </button>
                <button
                  type="button"
                  onClick={resetSimulation}
                  className="px-2.5 py-1.5 rounded-[4px] text-[11px] font-mono uppercase font-semibold cs-surface-alt flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* 4 Primary KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="cs-surface rounded-[4px] p-3.5">
                <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Attendance (Sim)
                </div>
                <div className="mt-1 font-mono-num text-xl sm:text-2xl font-bold">{attendance.toLocaleString()}</div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Cap: {capacity.toLocaleString()}
                </div>
              </div>
              <div className="cs-surface rounded-[4px] p-3.5">
                <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Avg Density
                </div>
                <div className="mt-1 font-mono-num text-xl sm:text-2xl font-bold" style={{ color: getDensityColor(avgDensity) }}>
                  {Math.round(avgDensity * 100)}%
                </div>
                <div className="mt-0.5 text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                  {getDensityLabel(avgDensity)}
                </div>
              </div>
              <div className="cs-surface rounded-[4px] p-3.5">
                <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Safety Score
                </div>
                <div
                  className="mt-1 font-mono-num text-xl sm:text-2xl font-bold"
                  style={{ color: safetyScore >= 60 ? '#18c98f' : safetyScore >= 35 ? '#f5a623' : '#f2545b' }}
                >
                  {safetyScore}/100
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Inverse avg density
                </div>
              </div>
              <div className="cs-surface rounded-[4px] p-3.5">
                <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Open Alerts
                </div>
                <div
                  className="mt-1 font-mono-num text-xl sm:text-2xl font-bold"
                  style={{ color: openAlerts > 0 ? '#f2545b' : '#18c98f' }}
                >
                  {openAlerts}
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {openAlerts > 0 ? 'Unack’d breaches' : 'All clear'}
                </div>
              </div>
            </div>

            {/* Charts Row */}
            {(showBar || showLine) && (
              <div className={`grid grid-cols-1 ${showBar && showLine ? 'xl:grid-cols-2' : ''} gap-4`}>
                {showBar && (
                  <div className="cs-surface rounded-[4px] p-4 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <h3 className="font-display text-sm font-semibold uppercase tracking-wide">Crowd Density by Zone</h3>
                      <span className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>Sim %</span>
                    </div>
                    <div className="h-[220px]">
                      <canvas ref={barCanvasRef} />
                    </div>
                  </div>
                )}
                {showLine && (
                  <div className="cs-surface rounded-[4px] p-4 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="font-display text-sm font-semibold uppercase tracking-wide">Predicted Congestion (+9s)</h3>
                      <span className="text-[10px] font-mono uppercase" style={{ color: 'var(--accent-cyan)' }}>
                        {prediction.engine || (prediction.source === 'vertex_ai' ? 'vertex' : 'local-wrc')} · ±{prediction.varianceBandPct ?? 0}% · {prediction.driftStatus || 'stable'}
                      </span>
                    </div>
                    <div className="h-[220px]">
                      <canvas ref={lineCanvasRef} />
                    </div>
                    <div className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                      <span>Confidence: {Math.round(prediction.confidence * 100)}% ({prediction.message})</span>
                      <span>Freshness: {prediction.generatedAt ? new Date(prediction.generatedAt).toLocaleTimeString() : '—'}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Seat-to-Destination Planner + Best Time to Leave */}
            {(activeTab === 'dashboard' || activeTab === 'twin') && (
              <SeatPlannerPanel />
            )}

            {/* CAD Vector Schematic + Optimal Route Finder */}
            {(activeTab === 'dashboard' || activeTab === 'twin') && (
              <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 items-start">
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold uppercase tracking-wide">
                      Interactive CAD Schematic &amp; Route Overlay
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setFreeOrbit(true);
                        scrollToScene(0);
                      }}
                      className="text-[11px] font-mono uppercase font-semibold cursor-pointer"
                      style={{ color: 'var(--accent-cyan)' }}
                    >
                      3D Orbit &uarr;
                    </button>
                  </div>
                  <StadiumFallback2D />
                </div>

                <div className="cs-surface rounded-[4px] p-4 space-y-3.5 min-w-0">
                  <div>
                    <h3 className="font-display text-sm font-semibold uppercase tracking-wide">Optimal Route Finder</h3>
                    <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                      Non-negative Dijkstra pathfinding across live zone densities.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <select
                      value={routeStart}
                      onChange={(e) => setRouteStart(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-[4px] text-xs font-medium cs-surface-alt"
                      aria-label="Route origin"
                    >
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          From: {z.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={routeEnd}
                      onChange={(e) => setRouteEnd(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-[4px] text-xs font-medium cs-surface-alt"
                      aria-label="Route destination"
                    >
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          To: {z.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => plotRoute(routeStart, routeEnd)}
                      className="flex-1 px-3 py-2 rounded-[4px] text-[11px] font-mono uppercase font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    >
                      <Route size={12} />
                      <span>Find Route</span>
                    </button>
                    {activeRoute && (
                      <button
                        type="button"
                        onClick={clearRoute}
                        className="px-3 py-2 rounded-[4px] text-[11px] font-mono uppercase font-medium cs-surface-alt cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {activeRoute && (
                    <div className="p-3 rounded-[4px] cs-surface-alt space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span style={{ color: 'var(--text-muted)' }}>ETA</span>
                        <span className="font-mono-num font-bold">~{activeRoute.minutes} min</span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: 'var(--text-muted)' }}>Compute</span>
                        <span className="font-mono-num">{activeRoute.calcTimeMs} ms</span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: 'var(--text-muted)' }}>Crowded avoided</span>
                        <span className="font-mono-num">{activeRoute.avoidedCount}</span>
                      </div>
                      <p
                        className="pt-1.5 border-t leading-relaxed text-[11px]"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                      >
                        {activeRoute.explanation}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={toggleEmergency}
                    className="w-full px-3 py-2 rounded-[4px] text-[11px] font-mono uppercase font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: isEmergency ? '#c9333c' : 'rgba(242, 84, 91, 0.14)',
                      border: '1px solid rgba(242, 84, 91, 0.45)',
                      color: isEmergency ? '#ffffff' : 'var(--status-high)',
                    }}
                  >
                    <ShieldAlert size={13} />
                    <span>{isEmergency ? 'End Emergency Mode' : 'Activate Emergency Evac'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Facilities & Wait Times */}
            {(activeTab === 'dashboard' || activeTab === 'facilities') && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {waitTimes.map((item) => {
                  const color = item.time >= 18 ? '#f2545b' : item.time >= 10 ? '#f5a623' : '#18c98f';
                  return (
                    <div key={item.id} className="cs-surface rounded-[4px] p-3.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold">{item.name}</div>
                        <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
                          Simulated wait
                        </div>
                      </div>
                      <div className="font-mono-num text-xl font-bold" style={{ color }}>
                        {item.time}m
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Alerts Management */}
            {(activeTab === 'dashboard' || activeTab === 'alerts') && (
              <div className="cs-surface rounded-[4px] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wide">
                    Escalation Alerts ({openAlerts} open · WATCH / HIGH / CRIT)
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => downloadBlob(`crowdsense-alerts-${Date.now()}.json`, exportAlertsJson(), 'application/json')}
                      className="px-2 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold cs-surface-alt cursor-pointer"
                    >
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadBlob(`crowdsense-alerts-${Date.now()}.csv`, exportAlertsCsv(), 'text/csv;charset=utf-8')}
                      className="px-2 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold cs-surface-alt cursor-pointer"
                    >
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={acknowledgeAllAlerts}
                      className="px-2.5 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold cs-surface-alt cursor-pointer"
                    >
                      Ack All
                    </button>
                    <button
                      type="button"
                      onClick={clearAckedAlerts}
                      className="px-2.5 py-1 rounded-[3px] text-[10px] font-mono uppercase font-semibold cs-surface-alt cursor-pointer"
                    >
                      Clear Ack&apos;d
                    </button>
                  </div>
                </div>
                {managedAlerts.length === 0 ? (
                  <p className="text-xs py-3" style={{ color: 'var(--text-muted)' }}>
                    No alerts recorded yet. Start the simulation or activate a stress scenario (Ingress / Halftime / Peak / Evac) to observe hysteresis-debounced escalation alerts.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {managedAlerts.map((a) => {
                      const sevColor = a.severity === 'CRITICAL' ? '#f2545b' : a.severity === 'HIGH' ? '#f5a623' : '#2ce0e8';
                      return (
                        <li
                          key={a.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-[3px] cs-surface-alt"
                          style={{ opacity: a.acknowledged ? 0.58 : 1 }}
                        >
                          <div className="text-xs flex flex-wrap items-center gap-2">
                            <span
                              className="px-1.5 py-0.5 rounded-[2px] text-[9px] font-mono font-bold uppercase"
                              style={{ border: `1px solid ${sevColor}`, color: sevColor }}
                            >
                              {a.severity}
                            </span>
                            <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
                              {new Date(a.timestamp).toLocaleTimeString()}
                            </span>
                            <span>{a.message}</span>
                            {a.acknowledged && a.ackedAt && (
                              <span className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                                (Ack @ {new Date(a.ackedAt).toLocaleTimeString()})
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={a.acknowledged}
                            onClick={() => acknowledgeAlert(a.id)}
                            className="px-2 py-0.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold cursor-pointer disabled:cursor-default"
                            style={{
                              border: '1px solid var(--border-strong)',
                              color: a.acknowledged ? 'var(--text-muted)' : 'var(--accent-cyan)',
                            }}
                          >
                            {a.acknowledged ? 'Ack’d' : 'Acknowledge'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* Settings & Honest Integration Matrix */}
            {activeTab === 'settings' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="cs-surface rounded-[4px] p-4 space-y-3">
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wide">Appearance &amp; Data Source</h3>
                  <div className="flex items-center justify-between">
                    <span className="text-xs">Theme Mode</span>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="px-3 py-1.5 rounded-[3px] text-[11px] font-mono uppercase font-semibold cs-surface-alt cursor-pointer"
                    >
                      {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs">Data Source View</span>
                    <select
                      value={dataSource}
                      onChange={(e) => setDataSource(e.target.value as 'demo_simulator' | 'live_firebase' | 'real_sensors')}
                      className="px-2.5 py-1.5 rounded-[3px] text-xs cs-surface-alt"
                    >
                      {Object.values(DATA_SOURCES).map((src) => (
                        <option key={src.id} value={src.id}>
                          {src.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="cs-surface rounded-[4px] p-4 space-y-2 text-xs">
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wide">Honest Integration Matrix</h3>
                  <div className="flex justify-between py-1 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span>Firebase Firestore</span>
                    <span style={{ color: firebaseStatus.connected ? '#18c98f' : 'var(--text-muted)' }}>
                      {firebaseStatus.connected ? `Connected (${firebaseStatus.projectId})` : 'Not configured'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span>Prediction Engine</span>
                    <span style={{ color: 'var(--accent-cyan)' }}>
                      {prediction.source === 'vertex_ai' ? 'Vertex AI Proxy' : 'Local WRC'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span>Real Hardware Sensors</span>
                    <span style={{ color: 'var(--text-muted)' }}>Not integrated</span>
                  </div>
                </div>

                <div className="cs-surface rounded-[4px] p-4 space-y-2.5 md:col-span-2">
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wide">Zone / Gate Block Overrides</h3>
                  <div className="flex flex-wrap gap-2">
                    {zones.map((z) => {
                      const blocked = blockedSet.has(z.id);
                      return (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => toggleZoneBlocked(z.id)}
                          className="px-2.5 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold cursor-pointer"
                          style={{
                            backgroundColor: blocked ? 'rgba(242,84,91,0.16)' : 'var(--bg-surface-alt)',
                            border: `1px solid ${blocked ? '#f2545b' : 'var(--border-subtle)'}`,
                            color: blocked ? '#f2545b' : 'var(--text-secondary)',
                          }}
                        >
                          {z.name}: {blocked ? 'BLOCKED' : 'OPEN'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="cs-surface rounded-[4px] p-4 space-y-2.5">
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wide">Saved Scenario Plans ({savedPlans.length})</h3>
                  {savedPlans.length === 0 ? (
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Click &ldquo;Save Plan&rdquo; in the Seat Planner to store shareable scenarios (opt-in Firestore or local).
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-xs max-h-40 overflow-y-auto">
                      {savedPlans.map((p) => (
                        <li key={p.id} className="px-2.5 py-1.5 rounded-[3px] cs-surface-alt flex justify-between gap-2">
                          <span className="truncate">{p.title}</span>
                          <span className="font-mono text-[10px] shrink-0" style={{ color: 'var(--accent-cyan)' }}>{p.storedIn}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="cs-surface rounded-[4px] p-4 space-y-2.5">
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wide">Operator Notes ({operatorNotes.length})</h3>
                  <form
                    className="flex gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!noteDraft.trim()) return;
                      await addOperatorNote(noteDraft);
                      setNoteDraft('');
                    }}
                  >
                    <input
                      type="text"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Log gate shift or incident note..."
                      className="flex-1 px-2.5 py-1.5 rounded-[3px] text-xs cs-surface-alt"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-[3px] text-[10px] font-mono uppercase font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    >
                      Add
                    </button>
                  </form>
                  <ul className="space-y-1 text-xs max-h-28 overflow-y-auto">
                    {operatorNotes.map((n) => (
                      <li key={n.id} className="py-1 border-b flex justify-between gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
                        <span>{n.text}</span>
                        <span className="font-mono text-[9px] shrink-0" style={{ color: 'var(--text-muted)' }}>{n.storedIn}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="cs-surface rounded-[4px] p-4 md:col-span-2">
                  <h3 className="font-display text-sm font-semibold uppercase tracking-wide mb-2.5">Recent System Events</h3>
                  <div className="max-h-56 overflow-y-auto space-y-1 text-xs">
                    {eventLog.slice(0, 12).map((ev) => (
                      <div key={ev.id} className="flex gap-3 py-1 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                        <span className="font-mono-num shrink-0" style={{ color: 'var(--text-muted)' }}>
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                        <span style={{ color: ev.severity === 'critical' ? '#f2545b' : 'var(--text-secondary)' }}>
                          {ev.message}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
