/**
 * The camera page. It runs MediaPipe on the device and posts only joint
 * positions to the app; no picture is stored or uploaded.
 */
const MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export type PoseMessage =
  | { type: 'ready' }
  | { type: 'pose'; points: [number, number, number][] | null }
  | { type: 'error'; reason: 'camera' | 'model' };

export const POSE_PAGE = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  html,body{margin:0;height:100%;background:#000;overflow:hidden}
  video,canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}
</style></head><body>
<video id="v" autoplay muted playsinline></video><canvas id="c"></canvas>
<script type="module">
const post = (message) => {
  const text = JSON.stringify({ squadfitPose: true, ...message });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
  else window.parent.postMessage(text, '*');
};
const video = document.getElementById('v');
const canvas = document.getElementById('c');
let stage = 'camera';
try {
  video.srcObject = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  await video.play();
  stage = 'model';
  const { FilesetResolver, PoseLandmarker } = await import('${MEDIAPIPE}/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks('${MEDIAPIPE}/wasm');
  const create = (delegate) => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: '${MODEL}', delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
  const landmarker = await create('GPU').catch(() => create('CPU'));
  post({ type: 'ready' });

  const draw = canvas.getContext('2d');
  let last = 0;
  const frame = () => {
    requestAnimationFrame(frame);
    const now = performance.now();
    if (now - last < 66 || video.readyState < 2) return;
    last = now;
    const found = landmarker.detectForVideo(video, now).landmarks[0];
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    draw.fillStyle = '#ff1f3d';
    const aspect = video.videoWidth / video.videoHeight;
    for (const point of found || []) {
      if (point.visibility < 0.5) continue;
      draw.beginPath();
      draw.arc(point.x * canvas.width, point.y * canvas.height, 5, 0, 7);
      draw.fill();
    }
    post({
      type: 'pose',
      points: found ? found.map((p) => [p.x * aspect, p.y, p.visibility]) : null,
    });
  };
  frame();
} catch (error) {
  post({ type: 'error', reason: stage });
}
</script></body></html>`;

export function parsePoseMessage(data: unknown): PoseMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const message = JSON.parse(data);
    return message?.squadfitPose ? message : null;
  } catch {
    return null;
  }
}
