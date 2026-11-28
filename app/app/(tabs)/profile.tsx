import { useState } from 'react';
import { Image, Linking, View } from 'react-native';

import { BadgeCard } from '@/components/BadgeCard';
import { ProfileForm } from '@/components/ProfileForm';
import { Button, Card, Choice, Screen, Txt, styles } from '@/components/ui';
import { chain } from '@/lib/chain';
import { errorText } from '@/lib/format';
import { explorerAddress, unlinkWallet } from '@/lib/onchain';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const { profile, refreshProfile } = useSession();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'wallet' | 'details'>('wallet');
  const [error, setError] = useState<string>();

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      await refreshProfile();
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  }

  return (
    <Screen>
      <Choice<'wallet' | 'details'>
        value={tab}
        onChange={setTab}
        options={[
          { label: 'Wallet', value: 'wallet' },
          { label: 'Details', value: 'details' },
        ]}
      />
      {tab === 'wallet' && (
        <Card>
          <View style={styles.inline}>
            <Image
              source={require('../../public/brands/solana.png')}
              style={{ width: 32, height: 32, borderRadius: 8 }}
            />
            <Txt variant="heading">Solana wallet</Txt>
          </View>
          {profile?.wallet_address ? (
            <>
              <Txt>
                {profile.wallet_address.slice(0, 6)}…{profile.wallet_address.slice(-6)}
              </Txt>
              <Txt variant="muted">Devnet</Txt>
              <Button
                title="View on Explorer"
                icon="open-outline"
                secondary
                onPress={() => Linking.openURL(explorerAddress(profile.wallet_address!))}
              />
              <Button title="Disconnect" secondary busy={busy} onPress={() => run(unlinkWallet)} />
            </>
          ) : (
            <>
              <Txt variant="muted">Phantom or Solflare on devnet. Signing is free.</Txt>
              <Button
                title="Connect wallet"
                icon="wallet"
                busy={busy}
                onPress={() => run(() => chain.connect())}
              />
            </>
          )}
          {error && <Txt variant="error">{error}</Txt>}
        </Card>
      )}
      {tab === 'wallet' && profile?.wallet_address && <BadgeCard userId={profile.id} />}
      {tab === 'details' && <ProfileForm submitLabel="Save profile" />}
      <Button title="Sign out" secondary onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
