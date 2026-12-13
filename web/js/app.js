// @ts-check

/**
 * Application entry point. Heavy processes are split into modules; this file
 * only assembles dependencies and binds user-facing controls.
 * @module app
 */

import { ApiClient } from "./api-client.js";
import { AudioPlayer } from "./audio-player.js";
import { CameraController } from "./camera-controller.js";
import {
  APPLICATION_BUILD_ID,
  DEFAULT_SERVER_BASE_URL,
  OCR_MODEL_DEFINITIONS,
  OCR_MODEL_PROFILE,
} from "./config.js";
import { ContentRepository } from "./content-loader.js";
import { loadModel } from "./model-cache.js";
import { OcrEngine } from "./ocr-engine.js";
import * as ui from "./workflow-ui.js";
import { WorkflowController } from "./workflow-controller.js";
import { initializeWordSegmenter } from "./word-frequency.js";

/** @type {WorkflowController|null} */
let workflowController = null;
/** @type {AudioPlayer|null} */
let audioPlayer = null;
/** @type {OcrEngine|null} */
let ocrEngine = null;
/** @type {Promise<void>|null} */
let modelInitializationPromise = null;
/** @type {Promise<void>|null} */
let cameraInitializationPromise = null;

/**
 * @param {number} loadedBytes
 * @param {number} totalBytes
 * @returns {void}
 */
function updateModelDownloadProgress(loadedBytes, totalBytes) {
  ui.setModelProgress(loadedBytes, totalBytes);
}

/**
 * Downloads cached models once, initializes OCR, and ensures TLS warm-up.
 * @returns {Promise<void>}
 */
async function initializeOcrModels() {
  if (modelInitializationPromise) return modelInitializationPromise;
  modelInitializationPromise = runModelInitialization();
  try {
    await modelInitializationPromise;
  } catch (error) {
    modelInitializationPromise = null;
    throw error;
  }
}

/**
 * @returns {Promise<void>}
 */
async function runModelInitialization() {
  if (!ocrEngine || !workflowController) return;
  ui.setModelStatus(`准备 ${OCR_MODEL_PROFILE}`, "pending");
  const modelBuffers = [];
  for (let index = 0; index < OCR_MODEL_DEFINITIONS.length; index += 1) {
    const definition = OCR_MODEL_DEFINITIONS[index];
    ui.setModelStatus(`加载模型 ${index + 1}/2 · ${definition.label}`);
    const result = await loadModel(definition, updateModelDownloadProgress);
    modelBuffers.push(result.buffer);
    ui.appendLog(
      result.cached
        ? `⚡ ${definition.label} 已从本地缓存读取`
        : `⬇️ ${definition.label} 下载完成并已缓存`,
      "info",
    );
  }

  ui.setModelStatus("正在初始化 OCR 与分词引擎");
  await initializeWordSegmenter();
  await ocrEngine.initialize(modelBuffers[0], modelBuffers[1]);
  ui.setModelProgress(1, 1);
  ui.setModelStatus(`${OCR_MODEL_PROFILE} 已就绪`, "ready");
  workflowController.markEngineReady();
  ui.appendLog("✅ OCR 模型和 Jieba 分词引擎已就绪", "success");
}

/**
 * @returns {Promise<void>}
 */
async function startCamera() {
  if (!workflowController) return;
  if (workflowController.camera.stream) return;
  ui.setCameraStatus("正在请求后置摄像头", "running");
  try {
    await workflowController.camera.start();
    ui.setCameraStatus("摄像头已开启，请对准书页", "running");
    workflowController.start();
    ui.appendLog("📷 后置摄像头已开启", "success");
  } catch (error) {
    ui.setCameraStatus(`摄像头不可用：${error.message}`, "error");
    ui.appendLog(`❌ 摄像头启动失败：${error.message}`, "error");
  }
}

/**
 * @returns {Promise<void>}
 */
async function ensureCamera() {
  if (cameraInitializationPromise) return cameraInitializationPromise;
  cameraInitializationPromise = startCamera();
  try {
    await cameraInitializationPromise;
  } finally {
    cameraInitializationPromise = null;
  }
}

/**
 * @returns {void}
 */
function handleStartButtonClick() {
  void ensureCamera();
  void initializeOcrModels().catch(handleModelInitializationError);
}

/**
 * @param {unknown} error
 * @returns {void}
 */
function handleModelInitializationError(error) {
  const message = error instanceof Error ? error.message : String(error);
  ui.setModelStatus(`模型加载失败：${message}`, "error");
  ui.appendLog(`❌ 模型初始化失败：${message}`, "error");
}

/**
 * @returns {void}
 */
function handleSwitchBookClick() {
  workflowController?.switchBook();
}

/**
 * @returns {void}
 */
function handleResumeAudioClick() {
  void audioPlayer?.resume().catch((error) => {
    ui.appendLog(`⚠️ 继续播放失败：${error.message}`, "warn");
  });
}

/**
 * @returns {void}
 */
function bindEvents() {
  document
    .getElementById("buttonStart")
    ?.addEventListener("click", handleStartButtonClick);
  document
    .getElementById("buttonSwitchBook")
    ?.addEventListener("click", handleSwitchBookClick);
  document
    .getElementById("buttonResumeAudio")
    ?.addEventListener("click", handleResumeAudioClick);
  document
    .getElementById("buttonClearLogs")
    ?.addEventListener("click", ui.clearLogs);
  window.addEventListener("beforeunload", cleanupApplication);
}

/**
 * @returns {void}
 */
function initializeApplication() {
  const apiClient = new ApiClient(DEFAULT_SERVER_BASE_URL);
  const audioElement = /** @type {HTMLAudioElement} */ (
    document.getElementById("htmlAudioPlayer")
  );
  const camera = new CameraController(
    /** @type {HTMLVideoElement} */ (document.getElementById("cameraVideo")),
    /** @type {HTMLCanvasElement} */ (
      document.getElementById("cameraOverlay")
    ),
  );
  const contentRepository = new ContentRepository(apiClient);
  ocrEngine = new OcrEngine();
  audioPlayer = new AudioPlayer(audioElement, apiClient, ui.setAudioState);
  workflowController = new WorkflowController({
    camera,
    ocrEngine,
    apiClient,
    contentRepository,
    audioPlayer,
    ui,
  });

  const serverAddress = document.getElementById("serverAddressText");
  if (serverAddress) {
    serverAddress.textContent = new URL(DEFAULT_SERVER_BASE_URL).host;
  }
  bindEvents();
  ui.setOcrTexts([]);
  ui.setAudioState(audioPlayer.getState());
  ui.appendLog(`🔖 客户端构建 ${APPLICATION_BUILD_ID}`, "info");
  ui.appendLog(`🌐 API 固定使用 ${DEFAULT_SERVER_BASE_URL}`, "info");

  void apiClient.warmUp();
  void initializeOcrModels().catch(handleModelInitializationError);
  void ensureCamera();
}

/**
 * @returns {void}
 */
function cleanupApplication() {
  workflowController?.camera.stop();
  workflowController?.dispose();
  audioPlayer?.dispose();
}

window.addEventListener("DOMContentLoaded", initializeApplication);
