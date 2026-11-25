import { useState } from 'react';

import { ProfileForm } from '@/components/ProfileForm';
import { Button, Card, Screen, Txt } from '@/components/ui';
import { chain } from '@/lib/chain';
import { errorText } from '@/lib/format';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const { profile, refreshProfile } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function connect() {
    setBusy(true);
    setError(undefined);
    try {
      await chain.connect();
      await refreshProfile();
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  }

  return (
    <Screen>
      <Card>
        <Txt variant="heading">Wallet</Txt>
        {profile?.wallet_address ? (
          <>
            <Txt>
              {profile.wallet_address.slice(0, 8)}…{profile.wallet_address.slice(-4)}
            </Txt>
            <Txt variant="muted">Mock wallet. No real funds.</Txt>
          </>
        ) : (
          <Button title="Connect wallet" onPress={connect} busy={busy} />
        )}
        {error && <Txt variant="error">{error}</Txt>}
      </Card>
      <ProfileForm submitLabel="Save profile" />
      <Button title="Sign out" secondary onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
