/**
 * Static configuration for the camera-driven companion client.
 * @module config
 */

export const APPLICATION_BUILD_ID = "3.0.0-20261213";
export const DEFAULT_SERVER_BASE_URL = "https://gray.net.cn:7860";
export const API_PREFIX = "/api/v1";

export const OCR_MODEL_PROFILE = "PP-OCRv6-Tiny";
export const OCR_MODEL_DEFINITIONS = Object.freeze([
  {
    key: "ppocr-v6-tiny-detection",
    label: "PP-OCRv6-Tiny 文本检测",
    url:
      "https://www.modelscope.cn/models/PaddlePaddle/PP-OCRv6_tiny_det_onnx/resolve/master/inference.onnx",
  },
  {
    key: "ppocr-v6-tiny-recognition",
    label: "PP-OCRv6-Tiny 文本识别",
    url:
      "https://www.modelscope.cn/models/PaddlePaddle/PP-OCRv6_tiny_rec_onnx/resolve/master/inference.onnx",
  },
]);

export const CAMERA_MAX_CAPTURE_SIDE = 960;
export const MATCH_IMAGE_SIDE = 224;
export const MATCH_IMAGE_QUALITY = 0.9;
export const OCR_INTERVAL_MILLISECONDS = 1400;
export const REQUIRED_STABLE_MATCHES = 2;
export const FRAME_FINGERPRINT_SIDE = 32;
export const FRAME_SIMILARITY_THRESHOLD = 8;

export const MODEL_CACHE_DATABASE_NAME = "picture-book-client-models";
export const MODEL_CACHE_DATABASE_VERSION = 1;
export const MODEL_CACHE_STORE_NAME = "model-files";
