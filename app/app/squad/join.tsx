import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { Button, Field, Screen, Txt } from '@/components/ui';
import { chain } from '@/lib/chain';
import { errorText } from '@/lib/format';

/** Accepts a bare code or a squadfit://squad/join?code=… link. */
const parseCode = (value: string) => value.match(/[?&]code=([a-z0-9]+)/i)?.[1] ?? value.trim();

export default function JoinSquad() {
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
      const squad = await chain.joinSquad(parseCode(value));
      router.replace(`/squad/${squad.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  async function scan() {
    const { granted } = await requestPermission();
    if (!granted) {
      setError('Camera access is needed to scan. You can type the code instead.');
      return;
    }
    scanned.current = false;
    setScanning(true);
  }

  return (
    <Screen>
      <Field
        label="Invite code or link"
        value={code}
        onChangeText={setCode}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button title="Join" onPress={() => join(code)} busy={busy} disabled={!code.trim()} />
      {scanning ? (
        <>
          <CameraView
            style={{ height: 320, borderRadius: 20, overflow: 'hidden' }}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (scanned.current) return;
              scanned.current = true;
              setScanning(false);
              setCode(parseCode(data));
              join(data);
            }}
          />
          <Button title="Stop scanning" secondary onPress={() => setScanning(false)} />
        </>
      ) : (
        <Button title="Scan QR code" secondary onPress={scan} />
      )}
      {error && <Txt variant="error">{error}</Txt>}
    </Screen>
  );
}
