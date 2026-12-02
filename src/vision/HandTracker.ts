import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import {
  classifyHands,
  mapLeftHandToOrbitControls,
  mapRightHandToConductor,
  type ConductorPointer,
  type NormalizedLandmark2D,
  type OrbitControlVector,
} from '../simulation/gestures';

export type TrackerStatus = 'idle' | 'loading-ai' | 'requesting-camera' | 'active' | 'error';

export interface HandTrackingSnapshot {
  status: TrackerStatus;
  errorMessage: string | null;
  leftHandDetected: boolean;
  rightHandDetected: boolean;
  orbit: OrbitControlVector;
  conductor: ConductorPointer | null;
}

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private rafId = 0;
  private lastVideoTime = -1;
  private lastDetectMs = 0;
  private wasPinching = false;
  private running = false;

  private onFrame: (snapshot: HandTrackingSnapshot) => void;

  constructor(onFrame: (snapshot: HandTrackingSnapshot) => void) {
    this.onFrame = onFrame;
  }

  public async start(videoEl: HTMLVideoElement, overlayCanvas: HTMLCanvasElement): Promise<void> {
    this.stop();
    this.videoEl = videoEl;
    this.overlayCanvas = overlayCanvas;
    this.running = true;

    this.emitStatus('loading-ai', null);

    try {
      if (!this.landmarker) {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        if (!this.running) return;
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: HAND_LANDMARKER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      }

      if (!this.running) return;
      this.emitStatus('requesting-camera', null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Webcam API unavailable in this browser context. Use HTTPS or localhost.');
      }

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 360 },
          facingMode: 'user',
        },
        audio: false,
      });

      if (!this.running) {
        this.releaseStream();
        return;
      }

      videoEl.srcObject = this.stream;
      await videoEl.play();

      overlayCanvas.width = videoEl.videoWidth || 640;
      overlayCanvas.height = videoEl.videoHeight || 360;

      this.emitStatus('active', null);
      this.loop();
    } catch (err) {
      if (!this.running) return;
      const message = this.formatMediaError(err);
      this.releaseStream();
      this.running = false;
      this.emitStatus('error', message);
    }
  }

  public stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.lastVideoTime = -1;
    this.wasPinching = false;
    this.releaseStream();

    if (this.overlayCanvas) {
      const ctx = this.overlayCanvas.getContext('2d');
      ctx?.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    }

    this.emitStatus('idle', null);
  }

  public dispose(): void {
    this.stop();
    this.landmarker?.close();
    this.landmarker = null;
  }

  private releaseStream() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
  }

  private emitStatus(status: TrackerStatus, errorMessage: string | null) {
    this.onFrame({
      status,
      errorMessage,
      leftHandDetected: false,
      rightHandDetected: false,
      orbit: { azimuthDelta: 0, zoomDelta: 0, pitchDelta: 0, isActive: false },
      conductor: null,
    });
  }

  private formatMediaError(err: unknown): string {
    if (err instanceof DOMException) {
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        return 'No webcam detected. Using pointer & keyboard conductor instead.';
      }
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        return 'Camera permission declined. Use mouse click & drag to conduct the grid.';
      }
      if (err.name === 'NotReadableError') {
        return 'Webcam is busy in another application. Pointer fallback remains active.';
      }
    }
    if (err instanceof Error) {
      return err.message;
    }
    return 'Unable to initialize hand tracking. Pointer fallback remains active.';
  }

  private loop = () => {
    if (!this.running || !this.videoEl || !this.landmarker || !this.overlayCanvas) {
      return;
    }

    const now = performance.now();
    // Process up to ~30Hz so webcam inference never starves the Three.js render loop
    if (
      this.videoEl.readyState >= 2 &&
      this.videoEl.currentTime !== this.lastVideoTime &&
      now - this.lastDetectMs >= 30
    ) {
      this.lastVideoTime = this.videoEl.currentTime;
      this.lastDetectMs = now;

      const result = this.landmarker.detectForVideo(this.videoEl, now);
      const { leftHand, rightHand } = classifyHands(
        result.landmarks ?? [],
        result.handedness ?? [],
      );

      const orbit = mapLeftHandToOrbitControls(leftHand, true);
      const conductor = mapRightHandToConductor(rightHand, this.wasPinching, true);
      this.wasPinching = conductor?.isPinching ?? false;

      this.drawSkeletonOverlay(leftHand, rightHand, conductor);

      this.onFrame({
        status: 'active',
        errorMessage: null,
        leftHandDetected: Boolean(leftHand),
        rightHandDetected: Boolean(rightHand),
        orbit,
        conductor,
      });
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private drawSkeletonOverlay(
    leftHand: NormalizedLandmark2D[] | null,
    rightHand: NormalizedLandmark2D[] | null,
    conductor: ConductorPointer | null,
  ) {
    const canvas = this.overlayCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const drawHand = (
      landmarks: NormalizedLandmark2D[],
      strokeColor: string,
      jointColor: string,
    ) => {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const conn of HandLandmarker.HAND_CONNECTIONS) {
        const a = landmarks[conn.start];
        const b = landmarks[conn.end];
        if (!a || !b) continue;
        // Mirror X on overlay canvas to match mirrored video preview
        ctx.moveTo((1 - a.x) * w, a.y * h);
        ctx.lineTo((1 - b.x) * w, b.y * h);
      }
      ctx.stroke();

      ctx.fillStyle = jointColor;
      for (const pt of landmarks) {
        ctx.beginPath();
        ctx.arc((1 - pt.x) * w, pt.y * h, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (leftHand) {
      drawHand(leftHand, 'rgba(52, 211, 153, 0.85)', '#a7f3d0');
    }
    if (rightHand) {
      drawHand(
        rightHand,
        conductor?.isPinching ? 'rgba(253, 224, 71, 0.95)' : 'rgba(56, 189, 248, 0.88)',
        conductor?.isPinching ? '#fef08a' : '#bae6fd',
      );
      if (conductor) {
        const tip = rightHand[8];
        ctx.strokeStyle = conductor.isPinching ? '#fde047' : '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc((1 - tip.x) * w, tip.y * h, conductor.isPinching ? 10 : 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}
