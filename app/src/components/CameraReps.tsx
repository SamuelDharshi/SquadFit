import { useCallback, useState } from 'react';

import { PoseCamera } from '@/components/PoseCamera';
import { Button, Ring, Txt } from '@/components/ui';
import type { PoseMessage } from '@/lib/posePage';
import { HOW_TO_STAND, createCounter, type Move } from '@/lib/reps';

const PROBLEM = {
  camera: 'Allow the camera to count your reps.',
  model: 'The rep counter could not load. Check your connection and start again.',
};

/** Counts reps with the front camera. There is no manual button. */
export function CameraReps({
  move,
  target,
  secondsLeft,
  busy,
  onDone,
}: {
  move: Move;
  target: number;
  /** Time still to pass before the server accepts the set. */
  secondsLeft: number;
  busy: boolean;
  onDone: (reps: number) => void;
}) {
  const [count] = useState(() => createCounter(move));
  const [reps, setReps] = useState(0);
  const [status, setStatus] = useState('Starting the camera…');

  const onMessage = useCallback(
    (message: PoseMessage) => {
      if (message.type === 'ready') setStatus(HOW_TO_STAND[move]);
      else if (message.type === 'error') setStatus(PROBLEM[message.reason]);
      else {
        const now = count(message.points);
        setReps(Math.min(now.reps, target));
        setStatus(now.visible ? 'Counting.' : HOW_TO_STAND[move]);
      }
    },
    [count, move, target],
  );

  return (
    <>
      <PoseCamera onMessage={onMessage} />
      <Ring value={reps} max={target} label={`of ${target} reps`} />
      <Txt style={{ textAlign: 'center' }}>{status}</Txt>
      <Button
        title={
          reps < target
            ? `${target - reps} to go`
            : secondsLeft > 0
              ? `Done in ${secondsLeft}s at the earliest`
              : 'Done'
        }
        dark
        busy={busy}
        disabled={reps < target || secondsLeft > 0}
        onPress={() => onDone(reps)}
      />
      <Txt variant="muted">The camera counts. Video stays on your device.</Txt>
    </>
  );
}
