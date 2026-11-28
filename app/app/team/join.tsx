import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { Button, Field, Screen, Txt } from '@/components/ui';
import { errorText } from '@/lib/format';
import { joinTeam } from '@/lib/team';

/** Accepts a code, a team name or a squadfit://team/join?code=… link. */
const parse = (value: string) => value.match(/[?&]code=([a-z0-9]+)/i)?.[1] ?? value.trim();

export default function JoinTeam() {
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(params.code ?? '');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [, requestPermission] = useCameraPermissions();
  const scanned = useRef(false);

  async function join(value: string) {
    setBusy(true);
    setError(undefined);
    try {
      await joinTeam(parse(value));
      router.replace('/team');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  async function scan() {
    const { granted } = await requestPermission();
    if (!granted) {
      setError('Allow the camera, or type the code.');
      return;
    }
    scanned.current = false;
    setScanning(true);
  }

  return (
    <Screen>
      <Field label="Team name or code" value={code} onChangeText={setCode} autoCapitalize="none" />
      <Button title="Join" onPress={() => join(code)} busy={busy} disabled={!code.trim()} />
      {scanning ? (
        <CameraView
          style={{ height: 320, borderRadius: 16, overflow: 'hidden' }}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (scanned.current) return;
            scanned.current = true;
            setScanning(false);
            join(data);
          }}
        />
      ) : (
        <Button title="Scan QR code" secondary onPress={scan} />
      )}
      {error && <Txt variant="error">{error}</Txt>}
    </Screen>
  );
}
