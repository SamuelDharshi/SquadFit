import { useState } from 'react';
import { Linking } from 'react-native';

import { ProfileForm } from '@/components/ProfileForm';
import { Button, Card, Screen, Txt } from '@/components/ui';
import { chain } from '@/lib/chain';
import { errorText } from '@/lib/format';
import { explorerAddress, unlinkWallet } from '@/lib/onchain';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const { profile, refreshProfile } = useSession();
  const [busy, setBusy] = useState(false);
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
      <Card>
        <Txt variant="heading">Solana wallet</Txt>
        {profile?.wallet_address ? (
          <>
            <Txt>
              {profile.wallet_address.slice(0, 6)}…{profile.wallet_address.slice(-6)}
            </Txt>
            <Txt variant="muted">Devnet. Your race points and prizes go to this wallet.</Txt>
            <Button
              title="View on Explorer"
              icon="open-outline"
              secondary
              onPress={() => Linking.openURL(explorerAddress(profile.wallet_address!))}
            />
            <Button
              title="Disconnect"
              secondary
              busy={busy}
              onPress={() => run(unlinkWallet)}
            />
          </>
        ) : (
          <>
            <Txt variant="muted">
              Connect Phantom or Solflare set to devnet. You will be asked to sign a message; it
              costs nothing and moves nothing.
            </Txt>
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
      <ProfileForm submitLabel="Save profile" />
      <Button title="Sign out" secondary onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
