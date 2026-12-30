import { useCrowdStore } from '@/stores/crowdStore';
import { LAYER_META, useScrollRig } from '@/stores/scrollRigStore';

interface CrowdHUDProps {
  onAckAlert: (id: string) => void;
  onInspectZone?: (zoneId: string) => void;
}

/**
 * Interactive HTML overlay positioned inside the 3D Stadium viewport.
 * Reads core crowd state from useCrowdStore independently of scroll resets.
 */
export function CrowdHUD({ onAckAlert, onInspectZone }: CrowdHUDProps) {
  const alerts = useCrowdStore((s) => s.alerts);
  const zones = useCrowdStore((s) => s.zones);
  const selectedZoneId = useCrowdStore((s) => s.selectedZoneId);
  const selectZone = useCrowdStore((s) => s.selectZone);
  const activeLayer = useScrollRig((s) => s.activeLayer);

  const selectedZone = zones.find((z) => z.id === selectedZoneId) || null;
  const openAlerts = alerts.filter((a) => !a.acknowledged);

  return (
    <div className="hud3d-overlay" aria-label="3D Stadium HUD">
      {/* Top-left active layer badge */}
      <div className="hud3d-chip">
        <span className="hud3d-dot" aria-hidden="true" />
        <span>{LAYER_META[activeLayer].label}</span>
      </div>

      {/* Selected Zone card */}
      {selectedZone && (
        <div className="hud3d-card hud3d-zone" role="region" aria-label="Selected zone inspector">
          <div className="hud3d-card-head">
            <span className="hud3d-kicker">{selectedZone.type.toUpperCase()}</span>
            <button
              type="button"
              className="hud3d-close"
              onClick={() => selectZone(null)}
              aria-label="Close zone card"
            >
              ✕
            </button>
          </div>
          <div className="hud3d-zone-name">{selectedZone.name}</div>
          <div className="hud3d-zone-row">
            <span className="mono hud3d-pct">
              {selectedZone.blocked ? 'CLOSED' : `${Math.round(selectedZone.density * 100)}%`}
            </span>
            {onInspectZone && (
              <button
                type="button"
                className="hud3d-btn"
                onClick={() => onInspectZone(selectedZone.id)}
              >
                Details
              </button>
            )}
          </div>
        </div>
      )}

      {/* Alerts card (interactive, persists across scroll) */}
      <div className="hud3d-card hud3d-alerts" role="region" aria-label="3D alerts feed">
        <div className="hud3d-card-head">
          <span className="hud3d-kicker">ALERTS ({openAlerts.length})</span>
        </div>
        {alerts.length === 0 ? (
          <p className="hud3d-empty">No active alerts.</p>
        ) : (
          <ul className="hud3d-alert-list">
            {alerts.slice(0, 4).map((a) => (
              <li
                key={a.id}
                className={`hud3d-alert sev-${a.severity} ${a.acknowledged ? 'is-acked' : ''}`}
              >
                <span className="hud3d-alert-msg">{a.message}</span>
                {!a.acknowledged && (
                  <button
                    type="button"
                    className="hud3d-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAckAlert(a.id);
                    }}
                  >
                    Ack
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
