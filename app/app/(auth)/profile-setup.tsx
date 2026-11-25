import { ProfileForm } from '@/components/ProfileForm';
import { Screen, Txt } from '@/components/ui';

export default function ProfileSetup() {
  return (
    <Screen>
      <Txt variant="muted">
        Only your name is shown to squad-mates. The rest stays private to you.
      </Txt>
      <ProfileForm submitLabel="Start" />
    </Screen>
  );
}
