import { useScrollRig } from '@/stores/scrollRigStore';
import { StadiumTurnstileBooth } from '@/components/StadiumProps';
import type { ZoneSnapshot } from '@/types/crowd';

interface EntryGatesProps {
  zones: ZoneSnapshot[];
}

/**
 * L2 Entry Gates: renders StadiumTurnstileBooth props at Gate A (West) and
 * Gate B (East), wired directly to live zone congestion / blocked status.
 */
export function EntryGates({ zones }: EntryGatesProps) {
  const gateWeight = useScrollRig((s) => s.layerWeights.gates);
  const concourseWeight = useScrollRig((s) => s.layerWeights.concourse);
  const opacity = Math.max(0.35, gateWeight, concourseWeight * 0.7);

  const gateA = zones.find((z) => z.id === 'gate_a');
  const gateB = zones.find((z) => z.id === 'gate_b');

  const statusA = gateA && (gateA.blocked || gateA.density >= 0.75) ? 'alert' : 'ok';
  const statusB = gateB && (gateB.blocked || gateB.density >= 0.75) ? 'alert' : 'ok';

  return (
    <group name="layer_entry_gates" visible={opacity > 0.02}>
      {/* Gate A — West Entry/Exit Pavilion */}
      <StadiumTurnstileBooth
        name="gate_a_turnstile"
        position={[-17.4, 0.05, 0]}
        rotationY={Math.PI / 2}
        status={statusA}
        lanes={3}
        opacity={opacity}
      />

      {/* Gate B — East Entry/Exit Pavilion */}
      <StadiumTurnstileBooth
        name="gate_b_turnstile"
        position={[17.4, 0.05, 0]}
        rotationY={-Math.PI / 2}
        status={statusB}
        lanes={3}
        opacity={opacity}
      />
    </group>
  );
}
