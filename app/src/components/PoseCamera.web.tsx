import { useEffect, useRef } from 'react';

import { POSE_PAGE, parsePoseMessage, type PoseMessage } from '@/lib/posePage';

/** Front camera with on-device pose tracking. */
export function PoseCamera({ onMessage }: { onMessage: (message: PoseMessage) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const message = parsePoseMessage(event.data);
      if (message) onMessage(message);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [onMessage]);

  return (
    <iframe
      ref={frame}
      title="Rep counter camera"
      srcDoc={POSE_PAGE}
      allow="camera"
      style={{ height: 380, width: '100%', border: 0, borderRadius: 16, background: '#000' }}
    />
  );
}
