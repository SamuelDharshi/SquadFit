import { useCameraPermissions } from 'expo-camera';
import { useEffect } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

import { POSE_PAGE, parsePoseMessage, type PoseMessage } from '@/lib/posePage';

/** Front camera with on-device pose tracking. */
export function PoseCamera({ onMessage }: { onMessage: (message: PoseMessage) => void }) {
  const [permission, request] = useCameraPermissions();

  useEffect(() => {
    if (!permission) return;
    if (!permission.granted) {
      request().then((result) => {
        if (!result.granted) onMessage({ type: 'error', reason: 'camera' });
      });
    }
  }, [permission, request, onMessage]);

  return (
    <View style={{ height: 380, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000' }}>
      {permission?.granted && (
        <WebView
          // A secure origin, so the page may open the camera.
          source={{ html: POSE_PAGE, baseUrl: 'https://localhost' }}
          originWhitelist={['*']}
          javaScriptEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          mediaCapturePermissionGrantType="grant"
          scrollEnabled={false}
          onMessage={(event) => {
            const message = parsePoseMessage(event.nativeEvent.data);
            if (message) onMessage(message);
          }}
        />
      )}
    </View>
  );
}
