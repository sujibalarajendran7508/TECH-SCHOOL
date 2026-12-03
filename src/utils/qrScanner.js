// Real Browser Camera & QR Image File Decoder using MediaDevices + jsQR (with camera device selection)

export async function listVideoCameras() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  } catch {
    return [];
  }
}

export class CameraQrScanner {
  constructor(videoEl, { onDetected, onError, onReady, deviceId = null }) {
    this.videoEl = videoEl;
    this.onDetected = onDetected;
    this.onError = onError;
    this.onReady = onReady;
    this.deviceId = deviceId;
    this.stream = null;
    this.rafId = null;
    this.active = false;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  }

  async start(overrideDeviceId = null) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onError?.(new Error('Camera API is unavailable in this browser.'));
      return false;
    }
    const chosenId = overrideDeviceId || this.deviceId;
    const videoConstraints = chosenId
      ? { deviceId: { exact: chosenId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();
      this.active = true;
      this.onReady?.();
      this._tick();
      return true;
    } catch (err) {
      this.onError?.(err);
      return false;
    }
  }

  _tick() {
    if (!this.active) return;
    if (this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0 && typeof window.jsQR === 'function') {
      this.canvas.width = this.videoEl.videoWidth;
      this.canvas.height = this.videoEl.videoHeight;
      this.ctx.drawImage(this.videoEl, 0, 0, this.canvas.width, this.canvas.height);
      const imageData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
      const code = window.jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
      if (code && code.data) {
        this.stop();
        this.onDetected?.(code.data);
        return;
      }
    }
    this.rafId = requestAnimationFrame(() => this._tick());
  }

  stop() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
  }
}

export function decodeQrFromImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No image file selected.'));
      return;
    }
    if (typeof window.jsQR !== 'function') {
      reject(new Error('QR decoder library not loaded.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = window.jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' });
        URL.revokeObjectURL(url);
        if (code && code.data) {
          resolve(code.data);
        } else {
          reject(new Error('No QR code detected in the uploaded image.'));
        }
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = url;
  });
}
