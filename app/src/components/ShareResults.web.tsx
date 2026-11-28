import { useState } from 'react';

import { Button, Txt } from '@/components/ui';

import type { ShareCardProps } from './ShareResults';

/** Draws the result card on a canvas: browsers cannot capture native views. */
function draw({ week, winner, prize, bestTeam }: ShareCardProps): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#0A0A0B';
  c.fillRect(0, 0, 1080, 1080);
  c.strokeStyle = '#FF1F3D';
  c.lineWidth = 16;
  c.strokeRect(40, 40, 1000, 1000);
  const line = (text: string, y: number, size: number, color: string, weight = 700) => {
    c.fillStyle = color;
    c.font = `${weight} ${size}px "Space Grotesk", system-ui, sans-serif`;
    // The last argument squeezes long names into the card.
    c.fillText(text, 100, y, 880);
  };
  line('SquadFit', 190, 56, '#FFFFFF');
  line(`WEEK ${week}`, 380, 40, '#FF1F3D');
  line(winner, 500, 96, '#FFFFFF');
  line(prize, 600, 44, '#D6D6DC', 400);
  line(`Best team: ${bestTeam}`, 720, 44, '#D6D6DC', 400);
  line('Solana devnet · test USDC', 960, 34, '#A8A8B0', 400);
  return canvas;
}

/** Shares the picture where the browser can, and downloads it where it cannot. */
export function ShareResults(props: ShareCardProps) {
  const [message, setMessage] = useState<string>();

  async function share() {
    setMessage(undefined);
    const canvas = draw(props);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    if (!blob) return setMessage('Could not make the image.');
    const file = new File([blob], `squadfit-week-${props.week}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      // Closing the share sheet rejects; that is not an error worth showing.
      await navigator.share({ files: [file] }).catch(() => {});
      return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(link.href);
    setMessage('Image downloaded.');
  }

  return (
    <>
      <Button title="Share image" icon="share-social" secondary onPress={share} />
      {message && <Txt variant="muted">{message}</Txt>}
    </>
  );
}
