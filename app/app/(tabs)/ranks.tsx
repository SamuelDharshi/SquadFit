import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Button, Card, Choice, Screen, Txt, styles } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { explorerTx } from '@/lib/onchain';
import { useSession } from '@/lib/session';
import { GRAND, loadAllTime, loadGlobal, myTeam, useSeasonRealtime } from '@/lib/team';
import { useColors } from '@/theme';

type Tab = 'week' | 'all';

export default function Ranks() {
  const userId = useSession().session!.user.id;
  const c = useColors();
  const [tab, setTab] = useState<Tab>('week');
  const load = useCallback(async () => {
    const [global, allTime, mine] = await Promise.all([loadGlobal(), loadAllTime(), myTeam(userId)]);
    return { ...global, allTime, mine };
  }, [userId]);
  const { data, error, reload } = useLoad(load);
  useSeasonRealtime(reload);

  const rank = (i: number) => (
    <Txt variant="number" color={i === 0 ? c.primary : c.muted} style={{ width: 34 }}>
      {i + 1}
    </Txt>
  );

  return (
    <Screen>
      <Card tone="primary">
        <Txt variant="title" color="#FFFFFF">
          {GRAND} USDC each
        </Txt>
        <Txt color="#FFFFFF">Grand prize for every member of the week&apos;s best team.</Txt>
      </Card>
      <Choice<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { label: 'This week', value: 'week' },
          { label: 'All time', value: 'all' },
        ]}
      />
      {error && <Txt variant="error">{error}</Txt>}

      {tab === 'week' &&
        data?.rows.map((row, i) => (
          <Card key={row.team_id} tone={row.team_id === data.mine?.id ? 'soft' : undefined}>
            <View style={styles.inline}>
              {rank(i)}
              <View style={{ flex: 1 }}>
                <Txt variant="heading">
                  {row.name}
                  {row.is_top ? ' 🏆' : ''}
                </Txt>
                <Txt variant="muted">
                  {row.total} pts · {row.depositors} members
                </Txt>
              </View>
              <Txt variant="number">{row.average.toFixed(1)}</Txt>
              {row.tx_signature && (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Open on Solana Explorer"
                  onPress={() => Linking.openURL(explorerTx(row.tx_signature!))}>
                  <Ionicons name="open-outline" size={20} color={c.primary} />
                </Pressable>
              )}
            </View>
          </Card>
        ))}
      {tab === 'week' && data && !data.rows.length && (
        <Txt variant="muted">No team has entered this week yet.</Txt>
      )}

      {tab === 'all' &&
        data?.allTime.map((row, i) => (
          <Card key={row.team_id} tone={row.team_id === data.mine?.id ? 'soft' : undefined}>
            <View style={styles.inline}>
              {rank(i)}
              <View style={{ flex: 1 }}>
                <Txt variant="heading">{row.name}</Txt>
                <Txt variant="muted">
                  {row.wins} weekly wins · {row.titles} season titles
                </Txt>
              </View>
              <Txt variant="number">{row.points}</Txt>
            </View>
          </Card>
        ))}

      <Txt variant="muted">
        {tab === 'week'
          ? 'Ranked by average points per member who deposited.'
          : 'Ordered by season titles, weekly wins, then total points.'}
      </Txt>
      <Button title="Results and prizes" icon="trophy" secondary onPress={() => router.push('/results')} />
    </Screen>
  );
}
