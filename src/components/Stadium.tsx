import { ExteriorBowl } from './layers/ExteriorBowl';
import { Concourse } from './layers/Concourse';
import { EntryGates } from './layers/EntryGates';
import { HeatmapOverlay } from './layers/HeatmapOverlay';
import { PathfindingRoutes } from './layers/PathfindingRoutes';
import type { CrowdState } from '@/types/crowd';

export interface StadiumSceneProps {
  crowdData: Pick<CrowdState, 'zones' | 'heatmap' | 'routes' | 'selectedZoneId'>;
  onSelectZone?: (zoneId: string) => void;
}

/**
 * Root R3F scene composer combining all 4 architectural layers:
 * L0 Exterior Bowl -> L1 Concourse -> L2 Entry Gates -> L3 Heatmap/Routes Overlay.
 */
export function Stadium({ crowdData, onSelectZone }: StadiumSceneProps) {
  return (
    <>
      <ExteriorBowl />
      <Concourse zones={crowdData.zones} />
      <EntryGates zones={crowdData.zones} />
      <HeatmapOverlay
        points={crowdData.heatmap}
        selectedZoneId={crowdData.selectedZoneId}
        onSelectZone={onSelectZone}
      />
      <PathfindingRoutes routes={crowdData.routes} />
    </>
  );
}
