import { useCallback, useState } from 'react';
import { Image, Linking, View } from 'react-native';

import { ShareResults } from '@/components/ShareResults';
import { Button, Card, PhotoHero, Screen, Txt, styles } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { errorText, usdc } from '@/lib/format';
import { explorerTx } from '@/lib/onchain';
import { useSession } from '@/lib/session';
import {
  GRAND,
  SEASON_PRIZE,
  claim,
  dayIndex,
  loadResults,
  seasonBadge,
  seasonNumber,
  settleGlobal,
  settleTeam,
  useSeasonRealtime,
  weekOfSeason,
  type PrizeKind,
} from '@/lib/team';
import { useNow } from '@/lib/useNow';
import { photos, useColors } from '@/theme';

const LABEL: Record<PrizeKind, string> = {
  team: 'team prize',
  grand: 'grand prize',
  season: 'season prize',
};

export default function Results() {
  const userId = useSession().session!.user.id;
  const c = useColors();
  const load = useCallback(() => loadResults(userId), [userId]);
  const { data, error, reload } = useLoad(load);
  useSeasonRealtime(reload);
  const now = useNow();
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<string>();

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setMessage(undefined);
    try {
      await action();
    } catch (err) {
      setMessage(errorText(err));
    }
    await reload();
    setBusy(undefined);
  }

  if (!data) {
    return (
      <Screen>
        <Txt variant={error ? 'error' : 'muted'}>{error ?? 'Loading…'}</Txt>
      </Screen>
    );
  }

  const { week, team, settled, winners, prizes, claimed } = data;
  const rest = dayIndex(week, now) >= 6;
  const names = winners.map((w) => w.name).join(' & ');
  const top = data.global.filter((r) => r.is_top).map((r) => r.name);

  return (
    <Screen>
      <PhotoHero image={photos.athletes} height={210} inset>
        <Txt variant="label" color={c.primary}>
          Week {week.week_no} · team winner
        </Txt>
        <Txt variant="title">{names || (settled ? 'No winner' : (team?.name ?? 'No team'))}</Txt>
        <Txt variant="muted">
          {winners.length
            ? `${usdc(winners[0].amount)}${winners.length > 1 ? ' each' : ''} · pot and bonus`
            : settled
              ? 'Deposits are refunded.'
              : 'Top scorer takes the pot plus 20 USDC.'}
        </Txt>
      </PhotoHero>

      <View style={styles.inline}>
        <Image source={require('../public/brands/usdc.png')} style={{ width: 28, height: 28 }} />
        <Txt variant="muted">Test USDC on Solana devnet. Unclaimed prizes do not expire.</Txt>
      </View>

      {team && !settled && (
        <Button
          title={rest ? 'Settle my team' : 'Opens on the rest day'}
          disabled={!rest}
          busy={busy === 'team'}
          onPress={() => run('team', () => settleTeam(week.id, team.id))}
        />
      )}

      {prizes.map((p) => (
        <Button
          key={`${p.week.id}-${p.kind}`}
          title={`Claim ${usdc(p.amount)} · week ${p.week.week_no} ${LABEL[p.kind]}`}
          icon="trophy"
          busy={busy === `${p.week.id}-${p.kind}`}
          onPress={() => run(`${p.week.id}-${p.kind}`, () => claim(p.week.id, p.kind))}
        />
      ))}

      <Card>
        <Txt variant="heading">Best team</Txt>
        <Txt variant="title">{week.global_tx ? top.join(' & ') || 'No winner' : 'Not settled'}</Txt>
        <Txt variant="muted">{GRAND} USDC for each member. Ties split it.</Txt>
        {!week.global_tx ? (
          <Button
            title={rest ? 'Settle all teams' : 'Opens on the rest day'}
            disabled={!rest}
            busy={busy === 'global'}
            onPress={() => run('global', () => settleGlobal(week.id))}
          />
        ) : (
          <Button
            title="Global settlement"
            icon="open-outline"
            secondary
            onPress={() => Linking.openURL(explorerTx(week.global_tx!))}
          />
        )}
      </Card>

      <Card tone="soft">
        <Txt variant="heading">
          Season {seasonNumber(week)} · week {weekOfSeason(week)} of 4
        </Txt>
        <Txt variant="muted">
          {data.champions.length
            ? `Champion: ${data.champions.join(' & ')}`
            : `Most weekly wins takes ${SEASON_PRIZE} USDC per member and a badge.`}
        </Txt>
        {data.isChampion && (
          <Button
            title="Mint champion badge"
            icon="ribbon"
            busy={busy === 'badge'}
            onPress={() =>
              run('badge', async () => {
                const badge = await seasonBadge(week.id);
                await Linking.openURL(explorerTx(badge.signature));
              })
            }
          />
        )}
      </Card>

      {data.teamTx && (
        <Button
          title="Team settlement"
          icon="open-outline"
          secondary
          onPress={() => Linking.openURL(explorerTx(data.teamTx!))}
        />
      )}
      {claimed.map((claim_) => (
        <Button
          key={claim_.tx_signature}
          title={`Claimed: week ${claim_.week.week_no} ${LABEL[claim_.kind]}`}
          icon="open-outline"
          secondary
          onPress={() => Linking.openURL(explorerTx(claim_.tx_signature))}
        />
      ))}

      {message && <Txt variant="error">{message}</Txt>}
      {(winners.length > 0 || top.length > 0) && (
        <ShareResults
          week={week.week_no}
          winner={names || (team?.name ?? 'SquadFit')}
          prize={winners.length ? `won ${usdc(winners[0].amount)} in ${team?.name}` : 'No team winner'}
          bestTeam={top.join(' & ') || 'not settled yet'}
        />
      )}
    </Screen>
  );
}
