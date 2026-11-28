import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Avatar, Button, Card, Choice, Screen, Txt, styles } from '@/components/ui';
import { useLoad } from '@/lib/data';
import {
  explorerUrl,
  loadBoard,
  useSeasonRealtime,
  type BoardRow,
  type BoardTab,
} from '@/lib/milestones';
import { useSession } from '@/lib/session';
import { useColors } from '@/theme';

function Row({ row, tab, mine }: { row: BoardRow; tab: BoardTab; mine: boolean }) {
  const c = useColors();
  return (
    <Card tone={mine ? 'soft' : undefined}>
      <View style={styles.inline}>
        <Txt variant="number" color={row.finish_rank === 1 ? c.primary : c.muted} style={{ width: 44 }}>
          {row.finish_rank}
        </Txt>
        <Avatar name={row.display_name} highlight={mine} />
        <View style={{ flex: 1 }}>
          <Txt variant="heading">
            {row.display_name}
            {mine ? ' (you)' : ''}
          </Txt>
          {tab === 'all' && <Txt variant="muted">{row.wins ?? 0} weekly wins</Txt>}
        </View>
        <Txt variant="number">{row.points}</Txt>
        {row.tx_signature ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Open on Solana Explorer"
            onPress={() => Linking.openURL(explorerUrl(row.tx_signature!))}>
            <Ionicons name="open-outline" size={20} color={c.primary} />
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

export default function Ranks() {
  const userId = useSession().session!.user.id;
  const [tab, setTab] = useState<BoardTab>('week');
  const load = useCallback(() => loadBoard(tab), [tab]);
  const { data, error, reload } = useLoad(load);
  useSeasonRealtime(reload);
  const me = data?.rows.find((r) => r.user_id === userId);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Choice<BoardTab>
          value={tab}
          onChange={setTab}
          options={[
            { label: 'Today', value: 'today' },
            { label: 'This week', value: 'week' },
            { label: 'All time', value: 'all' },
          ]}
        />
        {error && <Txt variant="error">{error}</Txt>}
        {data?.rows.map((row) => (
          <Row key={row.user_id} row={row} tab={tab} mine={row.user_id === userId} />
        ))}
        {data && !data.rows.length && <Txt variant="muted">No one has finished yet. Go first.</Txt>}
        <Button title="Weekly results" icon="trophy" secondary onPress={() => router.push('/results')} />
        <Txt variant="muted">
          Finish order and points are assigned by the SquadFit program on Solana devnet. Tap the
          arrow beside a name to see the transaction.
        </Txt>
      </Screen>
      <View style={{ padding: 12 }}>
        <Card tone="primary">
          <View style={styles.between}>
            <Txt variant="heading" color="#FFFFFF">
              {me ? `You are #${me.finish_rank}` : 'You are not ranked yet'}
            </Txt>
            <Txt variant="heading" color="#FFFFFF">
              {me ? `${me.points} pts` : '0 pts'}
            </Txt>
          </View>
        </Card>
      </View>
    </View>
  );
}
