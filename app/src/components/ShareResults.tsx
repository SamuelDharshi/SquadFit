import * as Sharing from 'expo-sharing';
import { useRef, useState, type ComponentRef } from 'react';
import { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { Button, Logo, Txt } from '@/components/ui';

export interface ShareCardProps {
  week: number;
  winner: string;
  prize: string;
  bestTeam: string;
}

/** A result card, shared as a picture. */
export function ShareResults({ week, winner, prize, bestTeam }: ShareCardProps) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [error, setError] = useState<string>();

  async function share() {
    setError(undefined);
    try {
      const uri = await captureRef(card, { format: 'png', result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png' });
    } catch {
      setError('Sharing is not available on this device.');
    }
  }

  return (
    <>
      <View
        ref={card}
        collapsable={false}
        style={{ backgroundColor: '#0A0A0B', borderColor: '#FF1F3D', borderWidth: 2, borderRadius: 16, padding: 22, gap: 8 }}>
        <Logo size={36} />
        <Txt variant="label" color="#FF1F3D">
          Week {week}
        </Txt>
        <Txt variant="title" color="#FFFFFF">
          {winner}
        </Txt>
        <Txt color="#D6D6DC">{prize}</Txt>
        <Txt color="#D6D6DC">Best team: {bestTeam}</Txt>
        <Txt variant="muted">SquadFit · Solana devnet · test USDC</Txt>
      </View>
      <Button title="Share image" icon="share-social" secondary onPress={share} />
      {error && <Txt variant="error">{error}</Txt>}
    </>
  );
}
