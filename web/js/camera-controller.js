// @ts-check

/**
 * Rear-camera preview, frame capture, and OCR overlay rendering.
 * @module camera-controller
 */

import { CAMERA_MAX_CAPTURE_SIDE } from "./config.js";
import { createCanvas } from "./image-utils.js";

/**
 * @typedef {import("./ocr-engine.js").OcrBox} OcrBox
 */

export class CameraController {
  /**
   * @param {HTMLVideoElement} videoElement
   * @param {HTMLCanvasElement} overlayCanvas
   */
  constructor(videoElement, overlayCanvas) {
    this.videoElement = videoElement;
    this.overlayCanvas = overlayCanvas;
    /** @type {MediaStream|null} */
    this.stream = null;
    /** @type {HTMLCanvasElement|null} */
    this.lastCapturedCanvas = null;
  }

  /**
   * @returns {Promise<void>}
   */
  async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("当前 WebView 不支持摄像头");
    }
    if (this.stream) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    this.videoElement.srcObject = this.stream;
    await this.videoElement.play();
    if (!this.videoElement.videoWidth) {
      await waitForVideoMetadata(this.videoElement);
    }
    this.resizeOverlay();
  }

  /**
   * @returns {boolean}
   */
  isReady() {
    return this.videoElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
  }

  /**
   * @returns {HTMLCanvasElement}
   */
  captureFrame() {
    const sourceWidth = this.videoElement.videoWidth;
    const sourceHeight = this.videoElement.videoHeight;
    if (!sourceWidth || !sourceHeight) throw new Error("摄像头画面尚未就绪");
    const scale = Math.min(
      1,
      CAMERA_MAX_CAPTURE_SIDE / Math.max(sourceWidth, sourceHeight),
    );
    const canvas = createCanvas(sourceWidth * scale, sourceHeight * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("无法创建 OCR 捕获画布");
    context.drawImage(
      this.videoElement,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    this.lastCapturedCanvas = canvas;
    return canvas;
  }

  /**
   * @param {HTMLCanvasElement} frameCanvas
   * @returns {ImageData}
   */
  readImageData(frameCanvas) {
    const context = frameCanvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("无法读取摄像头画面");
    return context.getImageData(0, 0, frameCanvas.width, frameCanvas.height);
  }

  /**
   * @param {OcrBox[]} boxes
   * @returns {void}
   */
  drawBoxes(boxes) {
    this.resizeOverlay();
    const context = this.overlayCanvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    const sourceCanvas = this.lastCapturedCanvas;
    if (!sourceCanvas) return;
    const scaleX = this.overlayCanvas.width / sourceCanvas.width;
    const scaleY = this.overlayCanvas.height / sourceCanvas.height;
    context.lineWidth = Math.max(2, this.overlayCanvas.width / 500);
    context.strokeStyle = "#63e6be";
    context.fillStyle = "rgba(99, 230, 190, 0.16)";
    for (const box of boxes) {
      if (!box.text.trim()) continue;
      context.fillRect(
        box.x * scaleX,
        box.y * scaleY,
        box.width * scaleX,
        box.height * scaleY,
      );
      context.strokeRect(
        box.x * scaleX,
        box.y * scaleY,
        box.width * scaleX,
        box.height * scaleY,
      );
    }
  }

  /**
   * @returns {void}
   */
  clearBoxes() {
    const context = this.overlayCanvas.getContext("2d");
    context?.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
  }

  /**
   * @returns {void}
   */
  resizeOverlay() {
    const width = this.videoElement.videoWidth || 1280;
    const height = this.videoElement.videoHeight || 720;
    if (
      this.overlayCanvas.width !== width ||
      this.overlayCanvas.height !== height
    ) {
      this.overlayCanvas.width = width;
      this.overlayCanvas.height = height;
    }
  }

  /**
   * @returns {void}
   */
  stop() {
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    this.videoElement.srcObject = null;
    this.clearBoxes();
  }
}

/**
 * @param {HTMLVideoElement} videoElement
 * @returns {Promise<void>}
 */
function waitForVideoMetadata(videoElement) {
  return new Promise((resolve) => {
    videoElement.addEventListener("loadedmetadata", () => resolve(), {
      once: true,
    });
  });
}

