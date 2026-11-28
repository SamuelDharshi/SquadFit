import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Button, Card, Choice, Field, PhotoHero, Screen, Txt, styles } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { errorText, usdc } from '@/lib/format';
import { explorerTx } from '@/lib/onchain';
import { useSession } from '@/lib/session';
import {
  BONUS,
  STAKE,
  clock,
  createTeam,
  dayIndex,
  deposit,
  getTestUsdc,
  joinTeam,
  leaveTeam,
  loadTeam,
  secondsUntil,
  useSeasonRealtime,
} from '@/lib/team';
import { useNow } from '@/lib/useNow';
import { photos, useColors } from '@/theme';

export default function TeamScreen() {
  const { session, profile } = useSession();
  const userId = session!.user.id;
  const c = useColors();
  const load = useCallback(() => loadTeam(userId), [userId]);
  const { data, error, reload } = useLoad(load);
  useSeasonRealtime(reload);
  const now = useNow();
  const [tab, setTab] = useState<'week' | 'invite'>('week');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [notice, setNotice] = useState<string>();

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setMessage(undefined);
    setNotice(undefined);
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

  const { week, upcoming, team, members } = data;

  if (!team) {
    return (
      <Screen>
        <PhotoHero image={photos.runners} height={190} inset>
          <Txt variant="title">Join a team</Txt>
          <Txt variant="muted">5 to 8 members.</Txt>
        </PhotoHero>
        <Card>
          <Field label="New team name" value={name} onChangeText={setName} maxLength={24} />
          <Button
            title="Create team"
            busy={busy === 'create'}
            disabled={name.trim().length < 2}
            onPress={() => run('create', () => createTeam(name))}
          />
        </Card>
        <Card>
          <Field
            label="Team name or invite code"
            value={code}
            onChangeText={setCode}
            autoCapitalize="none"
          />
          <Button
            title="Join team"
            secondary
            busy={busy === 'join'}
            disabled={!code.trim()}
            onPress={() => run('join', () => joinTeam(code))}
          />
        </Card>
        {message && <Txt variant="error">{message}</Txt>}
      </Screen>
    );
  }

  const day = dayIndex(week, now);
  // Before a week starts, its pot is the one filling up.
  const filling = day < 0 || (day > 5 && !!upcoming);
  const paid = day < 0 ? data.depositors : filling ? data.upcomingPaid : data.depositors;
  const pot = paid * STAKE;
  const shownWeek = filling && upcoming ? upcoming.week_no : week.week_no;

  return (
    <Screen>
      <PhotoHero image={photos.athletes} height={170} inset>
        <Txt variant="label" color={c.primary}>
          {members.length} of 8 members
        </Txt>
        <Txt variant="title">{team.name}</Txt>
      </PhotoHero>

      <Choice<'week' | 'invite'>
        value={tab}
        onChange={setTab}
        options={[
          { label: 'This week', value: 'week' },
          { label: 'Members', value: 'invite' },
        ]}
      />

      {tab === 'week' && (
        <>
          <View style={styles.row}>
            <Card style={{ flex: 1 }}>
              <Txt variant="number">{usdc(pot)}</Txt>
              <Txt variant="label">Week {shownWeek} pot</Txt>
            </Card>
            <Card tone="primary" style={{ flex: 1 }}>
              <Txt variant="number" color="#FFFFFF">
                {usdc(pot + BONUS)}
              </Txt>
              <Txt variant="label" color="#FFFFFF">
                Winner gets
              </Txt>
            </Card>
          </View>

          <Card>
            <Txt variant="heading">
              {day < 0
                ? `Week ${week.week_no} starts in ${clock(secondsUntil(week.starts_at, now))}`
                : day > 5
                  ? 'Rest day'
                  : `Week ${week.week_no}, day ${day + 1} of 6`}
            </Txt>
            <Txt variant="muted">
              {paid} deposited · {STAKE} USDC each · devnet
            </Txt>
            {paid < 5 && (
              <Txt variant="warning">
                {5 - paid} more deposits needed to race. Otherwise everyone is refunded.
              </Txt>
            )}
            {!profile?.wallet_address ? (
              <Button title="Connect wallet" icon="wallet" onPress={() => router.push('/profile')} />
            ) : !upcoming ? (
              <Txt variant="muted">Deposits for the next week open on the rest day.</Txt>
            ) : data.upcomingDeposit ? (
              <>
                <Txt variant="muted">You are in for week {upcoming.week_no}.</Txt>
                <Button
                  title="Your deposit on Explorer"
                  icon="open-outline"
                  secondary
                  onPress={() =>
                    data.upcomingDeposit?.tx_signature &&
                    Linking.openURL(explorerTx(data.upcomingDeposit.tx_signature))
                  }
                />
              </>
            ) : (
              <>
                <Button
                  title="Get test USDC"
                  secondary
                  busy={busy === 'faucet'}
                  onPress={() =>
                    run('faucet', async () => {
                      await getTestUsdc();
                      setNotice('Your wallet has 2 test USDC.');
                    })
                  }
                />
                <Button
                  title={`Deposit ${STAKE} USDC for week ${upcoming.week_no}`}
                  busy={busy === 'deposit'}
                  onPress={() => run('deposit', deposit)}
                />
              </>
            )}
          </Card>
          {day > 5 && (
            <Button title="Results and prizes" icon="trophy" onPress={() => router.push('/results')} />
          )}
          {notice && <Txt>{notice}</Txt>}
          {message && <Txt variant="error">{message}</Txt>}

          {members.map((m, i) => (
            <Card key={m.user_id} tone={m.user_id === userId ? 'soft' : undefined}>
              <View style={styles.inline}>
                <Txt
                  variant="number"
                  color={i === 0 && m.points ? c.primary : c.muted}
                  style={{ width: 34 }}>
                  {i + 1}
                </Txt>
                <View style={{ flex: 1 }}>
                  <Txt variant="heading">{m.display_name}</Txt>
                  <Txt variant="muted">
                    {m.deposited ? 'racing' : 'not in this week'}
                    {m.finishedToday ? ' · done today' : ''}
                  </Txt>
                </View>
                <Txt variant="number">{m.points}</Txt>
              </View>
            </Card>
          ))}
        </>
      )}

      {tab === 'invite' && (
        <>
          <Card>
            <View style={{ alignItems: 'center', padding: 16, backgroundColor: '#fff' }}>
              <QRCode value={`squadfit://team/join?code=${team.invite_code}`} size={210} />
            </View>
            <Txt style={{ textAlign: 'center' }}>Code: {team.invite_code}</Txt>
            <Button
              title="Share invite"
              onPress={() =>
                Share.share({
                  message: `Join my SquadFit team "${team.name}". Code: ${team.invite_code}`,
                }).catch(() => setMessage('Copy the code above.'))
              }
            />
          </Card>
          <Card>
            <Txt variant="muted">Members join or leave between weeks, never while racing.</Txt>
            <Button
              title="Leave team"
              secondary
              busy={busy === 'leave'}
              onPress={() => run('leave', leaveTeam)}
            />
          </Card>
          {message && <Txt variant="error">{message}</Txt>}
        </>
      )}
    </Screen>
  );
}
