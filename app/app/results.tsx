import { useState } from 'react';
import { Image, Linking, Share, View } from 'react-native';

import { Button, Card, PhotoHero, Screen, Txt, styles } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { errorText, usdc } from '@/lib/format';
import { dayIndex, explorerUrl, loadResults, useSeasonRealtime } from '@/lib/milestones';
import { claimPrize, explorerAddress, settleWeek } from '@/lib/onchain';
import { useSession } from '@/lib/session';
import { useNow } from '@/lib/useNow';
import { photos, useColors } from '@/theme';

export default function Results() {
  const userId = useSession().session!.user.id;
  const c = useColors();
  const { data, error, reload } = useLoad(loadResults);
  useSeasonRealtime(reload);
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
    } catch (err) {
      setMessage(errorText(err));
    }
    await reload();
    setBusy(false);
  }

  if (!data) {
    return (
      <Screen>
        <Txt variant={error ? 'error' : 'muted'}>{error ?? 'Loading…'}</Txt>
      </Screen>
    );
  }

  const { week, board, winners } = data;
  const restStarted = dayIndex(week, now) >= 6;
  const myWin = winners.find((w) => w.user_id === userId);

  return (
    <Screen>
      <PhotoHero image={photos.athletes} height={240} inset>
        <Txt variant="label" color={c.primary}>
          {week.settled_at ? (winners.length > 1 ? 'Joint winners' : 'Winner') : 'Prize'}
        </Txt>
        <Txt variant="title">
          {winners.length
            ? winners.map((w) => w.display_name).join(' & ')
            : usdc(Number(week.prize_amount))}
        </Txt>
        <Txt variant="muted">
          {winners.length
            ? `${usdc(Number(winners[0].amount))} each · devnet test USDC`
            : week.settled_at
              ? 'Nobody scored this week.'
              : 'Top score on the rest day takes it. Ties split it.'}
        </Txt>
      </PhotoHero>

      <View style={styles.inline}>
        <Image source={require('../public/brands/usdc.png')} style={{ width: 28, height: 28 }} />
        <Txt variant="muted">Test USDC on Solana devnet</Txt>
      </View>

      {!week.settled_at && (
        <Button
          title={restStarted ? 'Settle the week' : 'Opens on the rest day'}
          icon="checkmark-done"
          busy={busy}
          disabled={!restStarted}
          onPress={() => run(() => settleWeek(week.id))}
        />
      )}

      {myWin && !myWin.claimed && (
        <Button
          title={`Claim ${usdc(Number(myWin.amount))}`}
          icon="trophy"
          busy={busy}
          onPress={() => run(() => claimPrize(week.id))}
        />
      )}
      {myWin?.claim_tx && (
        <Button
          title="Claimed: view transaction"
          icon="open-outline"
          secondary
          onPress={() => Linking.openURL(explorerUrl(myWin.claim_tx!))}
        />
      )}
      {week.chain_address && (
        <Button
          title="Prize vault week on Explorer"
          icon="open-outline"
          secondary
          onPress={() => Linking.openURL(explorerAddress(week.chain_address!))}
        />
      )}
      {week.settle_tx && (
        <Button
          title="Settlement transaction"
          icon="open-outline"
          secondary
          onPress={() => Linking.openURL(explorerUrl(week.settle_tx!))}
        />
      )}

      {winners.length > 0 && (
        <Button
          title="Share the result"
          icon="share-social"
          secondary
          onPress={() =>
            Share.share({
              message: `${winners.map((w) => w.display_name).join(' and ')} won this week on SquadFit.`,
            }).catch(() => setMessage('Sharing is not available here.'))
          }
        />
      )}
      {message && <Txt variant="error">{message}</Txt>}

      {board.map((row) => (
        <Card key={row.user_id}>
          <View style={styles.between}>
            <Txt variant="heading">
              {row.finish_rank}. {row.display_name}
            </Txt>
            <Txt variant="heading">{row.points}</Txt>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
