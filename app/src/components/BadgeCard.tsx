import { useCallback, useState } from 'react';
import { Linking } from 'react-native';

import { useLoad } from '@/lib/data';
import { errorText } from '@/lib/format';
import { explorerTx } from '@/lib/onchain';
import { callFunction, supabase } from '@/lib/supabase';
import { Button, Card, ProgressBar, Txt } from './ui';

const NEEDED = 4;

/** The soulbound badge for a 4-week streak. */
export function BadgeCard({ userId }: { userId: string }) {
  const load = useCallback(async () => {
    const [streak, badge] = await Promise.all([
      supabase.from('streaks').select('best_streak').eq('user_id', userId).maybeSingle(),
      supabase.from('badges').select('tx_signature').eq('user_id', userId).maybeSingle(),
    ]);
    return { best: streak.data?.best_streak ?? 0, signature: badge.data?.tx_signature };
  }, [userId]);
  const { data, reload } = useLoad(load);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function claim() {
    setBusy(true);
    setError(undefined);
    try {
      await callFunction('badge', {});
    } catch (err) {
      setError(errorText(err));
    }
    await reload();
    setBusy(false);
  }

  if (!data) return null;
  return (
    <Card>
      <Txt variant="heading">4-week badge</Txt>
      {data.signature ? (
        <Button
          title="Your badge on Explorer"
          icon="ribbon"
          secondary
          onPress={() => Linking.openURL(explorerTx(data.signature!))}
        />
      ) : (
        <>
          <ProgressBar value={data.best} max={NEEDED} />
          <Txt variant="muted">
            {Math.min(data.best, NEEDED)} of {NEEDED} weeks
          </Txt>
          <Button
            title="Mint badge"
            icon="ribbon"
            busy={busy}
            disabled={data.best < NEEDED}
            onPress={claim}
          />
        </>
      )}
      {error && <Txt variant="error">{error}</Txt>}
    </Card>
  );
}
