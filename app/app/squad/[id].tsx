import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import {
  Avatar,
  Button,
  Card,
  Choice,
  PhotoHero,
  ProgressBar,
  Screen,
  Txt,
  styles,
} from '@/components/ui';
import { chain } from '@/lib/chain';
import { inviteLink, squadDetail, useLoad, useSquadRealtime, type SquadDetail } from '@/lib/data';
import { errorText, timeLeft, usdc } from '@/lib/format';
import { useSession } from '@/lib/session';
import { photos, useColors } from '@/theme';

const VOUCH_AMOUNTS = [0.5, 1, 2];

type SquadTab = 'week' | 'board' | 'invite';

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function LastWeek({ data }: { data: SquadDetail }) {
  const last = data.lastSettlement!;
  const name = (id: string) =>
    data.members.find((m) => m.user_id === id)?.display_name ?? 'Former member';
  return (
    <Card>
      <Txt variant="heading">Week {last.week} result</Txt>
      <Txt variant="muted">
        {last.result.refundedAll
          ? 'Nobody hit the goal, so everything was refunded.'
          : `${usdc(last.result.pool)} redistributed.`}
      </Txt>
      {last.result.pledges.map((p) => (
        <Txt key={p.userId}>
          {name(p.userId)}: {p.hit ? 'hit' : 'missed'} · gets {usdc(p.payout)}
        </Txt>
      ))}
      {last.result.vouches.map((v) => (
        <Txt key={`${v.voucherId}-${v.memberId}`} variant="muted">
          {name(v.voucherId)} on {name(v.memberId)}: {v.status} · gets {usdc(v.payout)}
        </Txt>
      ))}
    </Card>
  );
}

export default function SquadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession().session!.user.id;
  const c = useColors();
  const load = useCallback(() => squadDetail(id), [id]);
  const { data, error, reload } = useLoad(load);
  useSquadRealtime(id, reload);
  const now = useNow();

  const [amount, setAmount] = useState(1);
  const [busy, setBusy] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [tab, setTab] = useState<SquadTab>('week');

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setActionError(undefined);
    try {
      await action();
    } catch (err) {
      setActionError(errorText(err));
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

  const { squad, members, pledged, vouches } = data;
  const remaining = Date.parse(squad.week_started_at) + squad.week_length_seconds * 1000 - now;
  const over = remaining <= 0;
  const name = (uid: string) => members.find((m) => m.user_id === uid)?.display_name ?? '?';

  return (
    <Screen>
      <Stack.Screen options={{ title: squad.name }} />
      <Choice<SquadTab>
        value={tab}
        onChange={setTab}
        options={[
          { label: 'Week', value: 'week' },
          { label: 'Board', value: 'board' },
          { label: 'Invite', value: 'invite' },
        ]}
      />
      {actionError && <Txt variant="error">{actionError}</Txt>}

      {tab === 'week' && (
        <>
          <PhotoHero image={photos.track} height={200} inset>
            <View style={styles.between}>
              <Txt variant="label" color={c.onInkMuted}>
                WEEK {squad.current_week}
              </Txt>
              <Txt variant="label" color={c.primary}>
                {timeLeft(remaining)}
              </Txt>
            </View>
            <Txt variant="display" color={c.onInk}>
              {squad.goal_target.toLocaleString()}
            </Txt>
            <Txt variant="muted" color={c.onInkMuted}>
              {squad.goal_type} this week · pledge {usdc(Number(squad.pledge_amount))} · play money
            </Txt>
            {!pledged.has(userId) && !over && (
              <Button
                title={`Pledge ${usdc(Number(squad.pledge_amount))}`}
                busy={busy === 'pledge'}
                onPress={() => run('pledge', () => chain.pledge(squad.id))}
              />
            )}
            {pledged.has(userId) && <Txt color={c.onInk}>Your pledge is locked.</Txt>}
            <Button
              title="Settle week"
              icon="checkmark-done"
              disabled={!over}
              busy={busy === 'settle'}
              onPress={() => run('settle', () => chain.settleWeek(squad.id, squad.current_week))}
            />
          </PhotoHero>
          {data.lastSettlement && <LastWeek data={data} />}
        </>
      )}

      {tab === 'board' && (
        <>
          {!over && (
            <>
              <Txt variant="label">Vouch amount (USDC)</Txt>
              <Choice
                value={amount}
                onChange={setAmount}
                options={VOUCH_AMOUNTS.map((v) => ({ label: String(v), value: v }))}
              />
            </>
          )}
          {members.map((m, index) => {
            const backers = vouches.filter((v) => v.member_id === m.user_id);
            const isMe = m.user_id === userId;
            const alreadyBacked = backers.some((v) => v.voucher_id === userId);
            const backsMe = vouches.some(
              (v) => v.voucher_id === m.user_id && v.member_id === userId,
            );
            return (
              <Card key={m.user_id}>
                <View style={styles.inline}>
                  <Avatar name={m.display_name} highlight={isMe} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="heading">
                      {m.display_name}
                      {isMe ? ' (you)' : ''}
                    </Txt>
                    <Txt variant="muted">{m.streak.current_streak} wk streak</Txt>
                  </View>
                  <Txt variant="title" color={index === 0 ? c.primary : c.muted}>
                    #{index + 1}
                  </Txt>
                </View>
                <ProgressBar value={m.total} max={squad.goal_target} />
                <Txt variant="muted">
                  {m.total.toLocaleString()} / {squad.goal_target.toLocaleString()} ·{' '}
                  {pledged.has(m.user_id) ? 'pledged' : 'no pledge yet'}
                </Txt>
                {backers.map((v) => (
                  <Txt key={v.voucher_id} variant="muted">
                    {name(v.voucher_id)} vouched {usdc(v.amount)}
                  </Txt>
                ))}
                {!isMe && !over && pledged.has(m.user_id) && !alreadyBacked && (
                  <>
                    <Button
                      title={`Vouch ${amount} USDC`}
                      secondary
                      disabled={backsMe}
                      busy={busy === m.user_id}
                      onPress={() => run(m.user_id, () => chain.vouch(squad.id, m.user_id, amount))}
                    />
                    {backsMe && <Txt variant="muted">They vouched for you.</Txt>}
                  </>
                )}
              </Card>
            );
          })}
        </>
      )}

      {tab === 'invite' && (
        <Card>
          <View style={{ alignItems: 'center', padding: 16, backgroundColor: '#fff' }}>
            <QRCode value={inviteLink(squad.invite_code)} size={220} />
          </View>
          <Txt style={{ textAlign: 'center' }}>Code: {squad.invite_code}</Txt>
          <Button
            title="Share invite link"
            onPress={() =>
              Share.share({
                message: `Join my SquadFit squad "${squad.name}": ${inviteLink(squad.invite_code)} (code ${squad.invite_code})`,
              }).catch(() => setActionError('Copy the code above.'))
            }
          />
        </Card>
      )}
    </Screen>
  );
}
