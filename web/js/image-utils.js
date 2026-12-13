// @ts-check

/**
 * Camera frame compression and lightweight similarity helpers.
 * @module image-utils
 */

import {
  FRAME_FINGERPRINT_SIDE,
  MATCH_IMAGE_QUALITY,
  MATCH_IMAGE_SIDE,
} from "./config.js";

/**
 * @param {number} width
 * @param {number} height
 * @returns {HTMLCanvasElement}
 */
export function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {number} [side=MATCH_IMAGE_SIDE]
 * @param {number} [quality=MATCH_IMAGE_QUALITY]
 * @returns {Promise<Blob>}
 */
export function canvasToJpegBlob(
  canvas,
  side = MATCH_IMAGE_SIDE,
  quality = MATCH_IMAGE_QUALITY,
) {
  const outputCanvas = createCanvas(side, side);
  const context = outputCanvas.getContext("2d");
  if (!context) throw new Error("无法创建图片压缩画布");
  context.drawImage(canvas, 0, 0, side, side);
  return new Promise((resolve, reject) => {
    outputCanvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("匹配图片压缩失败"));
      },
      "image/jpeg",
      quality,
    );
  });
}

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {Uint8Array}
 */
export function computeFrameFingerprint(canvas) {
  const fingerprintCanvas = createCanvas(
    FRAME_FINGERPRINT_SIDE,
    FRAME_FINGERPRINT_SIDE,
  );
  const context = fingerprintCanvas.getContext("2d", {
    willReadFrequently: true,
  });
  if (!context) throw new Error("无法创建画面指纹画布");
  context.drawImage(
    canvas,
    0,
    0,
    fingerprintCanvas.width,
    fingerprintCanvas.height,
  );
  const pixels = context.getImageData(
    0,
    0,
    fingerprintCanvas.width,
    fingerprintCanvas.height,
  ).data;
  const fingerprint = new Uint8Array(
    fingerprintCanvas.width * fingerprintCanvas.height,
  );
  for (let index = 0; index < fingerprint.length; index += 1) {
    const pixelOffset = index * 4;
    fingerprint[index] = Math.round(
      pixels[pixelOffset] * 0.299 +
        pixels[pixelOffset + 1] * 0.587 +
        pixels[pixelOffset + 2] * 0.114,
    );
  }
  return fingerprint;
}

/**
 * @param {Uint8Array|null} left
 * @param {Uint8Array|null} right
 * @returns {number}
 */
export function fingerprintDistance(left, right) {
  if (!left || !right || left.length !== right.length) return 255;
  let totalDifference = 0;
  for (let index = 0; index < left.length; index += 1) {
    totalDifference += Math.abs(left[index] - right[index]);
  }
  return totalDifference / left.length;
}

