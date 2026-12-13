// @ts-check

/**
 * Coordinates camera frames, OCR, stable matching, and page transitions.
 * @module workflow-controller
 */

import {
  FRAME_SIMILARITY_THRESHOLD,
  OCR_INTERVAL_MILLISECONDS,
} from "./config.js";
import {
  canvasToJpegBlob,
  computeFrameFingerprint,
  fingerprintDistance,
} from "./image-utils.js";
import { StableMatchTracker } from "./match-stability.js";
import { buildWordFrequency } from "./word-frequency.js";

/**
 * @typedef {Object} OcrPayload
 * @property {string[]} texts
 * @property {Record<string, number>} wordFrequency
 * @property {Blob} imageBlob
 * @property {Uint8Array} fingerprint
 */

/**
 * @typedef {Object} WorkflowDependencies
 * @property {import("./camera-controller.js").CameraController} camera
 * @property {import("./ocr-engine.js").OcrEngine} ocrEngine
 * @property {import("./api-client.js").ApiClient} apiClient
 * @property {import("./content-loader.js").ContentRepository} contentRepository
 * @property {import("./audio-player.js").AudioPlayer} audioPlayer
 * @property {typeof import("./workflow-ui.js")} ui
 */

export class WorkflowController {
  /**
   * @param {WorkflowDependencies} dependencies
   */
  constructor(dependencies) {
    this.camera = dependencies.camera;
    this.ocrEngine = dependencies.ocrEngine;
    this.apiClient = dependencies.apiClient;
    this.contentRepository = dependencies.contentRepository;
    this.audioPlayer = dependencies.audioPlayer;
    this.ui = dependencies.ui;
    this.mode = "cover";
    this.currentBookId = "";
    this.currentPageId = "";
    this.currentPageIndex = null;
    this.bookName = "";
    this.matchTracker = new StableMatchTracker();
    /** @type {OcrPayload|null} */
    this.lastOcrPayload = null;
    this.operationGeneration = 0;
    this.isBusy = false;
    this.isEngineReady = false;
    this.isRunning = false;
  }

  /**
   * @returns {void}
   */
  markEngineReady() {
    this.isEngineReady = true;
    this.updateModeStatus("封面匹配", "请将绘本封面完整放入画面");
  }

  /**
   * @returns {void}
   */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.loopTimer = window.setInterval(this.processFrame, OCR_INTERVAL_MILLISECONDS);
    void this.processFrame();
  }

  /** @returns {Promise<void>} */
  processFrame = async () => {
    if (
      this.isBusy ||
      !this.isEngineReady ||
      !this.camera.isReady()
    ) {
      return;
    }
    this.isBusy = true;
    const operationGeneration = this.operationGeneration;
    try {
      const frameCanvas = this.camera.captureFrame();
      const fingerprint = computeFrameFingerprint(frameCanvas);
      const distance = fingerprintDistance(
        fingerprint,
        this.lastOcrPayload?.fingerprint ?? null,
      );
      if (
        this.mode === "page" &&
        this.currentPageId &&
        distance < FRAME_SIMILARITY_THRESHOLD
      ) {
        this.ui.setWorkflowStatus("阅读中", "画面未变化，等待翻页");
        return;
      }

      const payload =
        this.lastOcrPayload && distance < FRAME_SIMILARITY_THRESHOLD
          ? this.lastOcrPayload
          : await this.createOcrPayload(frameCanvas, fingerprint);
      if (operationGeneration !== this.operationGeneration) return;
      this.lastOcrPayload = payload;
      this.ui.setOcrTexts(payload.texts);
      this.ui.setWorkflowStatus(
        this.mode === "cover" ? "正在匹配封面" : "正在匹配书页",
        "已识别画面，正在请求服务端",
      );
      if (this.mode === "cover") {
        await this.matchCover(payload, operationGeneration);
      } else {
        await this.matchPage(payload, operationGeneration);
      }
    } catch (error) {
      if (error?.name !== "AbortError") {
        this.ui.appendLog(`⚠️ 识别流程：${error.message}`, "warn");
        this.ui.setWorkflowStatus("识别异常", error.message);
      }
    } finally {
      this.isBusy = false;
    }
  };

  /**
   * @param {HTMLCanvasElement} frameCanvas
   * @param {Uint8Array} fingerprint
   * @returns {Promise<OcrPayload>}
   */
  async createOcrPayload(frameCanvas, fingerprint) {
    const imageData = this.camera.readImageData(frameCanvas);
    const boxes = await this.ocrEngine.recognize(imageData);
    this.camera.drawBoxes(boxes);
    const texts = boxes
      .map((box) => box.text.trim())
      .filter((text) => text.length > 0);
    const wordFrequency = await buildWordFrequency(texts);
    const imageBlob = await canvasToJpegBlob(frameCanvas);
    return { texts, wordFrequency, imageBlob, fingerprint };
  }

  /**
   * @param {OcrPayload} payload
   * @param {number} operationGeneration
   * @returns {Promise<void>}
   */
  async matchCover(payload, operationGeneration) {
    const match = await this.apiClient.matchBookCover(
      payload.imageBlob,
      payload.texts,
      payload.wordFrequency,
    );
    if (operationGeneration !== this.operationGeneration) return;
    const stability = this.matchTracker.observe(match.id);
    this.showStability(stability);
    if (!stability.stable) return;

    this.audioPlayer.stopAndClear("已确认封面，正在加载讲解");
    this.currentBookId = match.id;
    this.mode = "page";
    this.currentPageId = "";
    this.currentPageIndex = null;
    this.matchTracker.reset();
    const content = await this.contentRepository.loadCoverContent(
      this.currentBookId,
    );
    if (operationGeneration !== this.operationGeneration) return;
    this.bookName = content.book.name || "";
    this.currentPageId = content.page.id;
    this.currentPageIndex = content.page.index;
    this.ui.setBookStatus(this.currentBookId, this.bookName);
    this.ui.setPageStatus(content.page.id, content.page.index);
    this.ui.setWorkflowStatus("阅读中", "封面已确认，接下来识别内页翻页");
    this.audioPlayer.replaceWithSegments(content.segments);
    this.ui.appendLog(
      `📖 已稳定识别《${this.bookName || this.currentBookId.slice(0, 8)}》`,
      "success",
    );
  }

  /**
   * @param {OcrPayload} payload
   * @param {number} operationGeneration
   * @returns {Promise<void>}
   */
  async matchPage(payload, operationGeneration) {
    const match = await this.apiClient.matchBookPage(
      this.currentBookId,
      payload.imageBlob,
      payload.texts,
      payload.wordFrequency,
    );
    if (operationGeneration !== this.operationGeneration) return;
    const stability = this.matchTracker.observe(match.id);
    this.showStability(stability);
    if (!stability.stable) return;
    if (match.id === this.currentPageId) {
      this.matchTracker.reset();
      this.ui.setWorkflowStatus("阅读中", "页码未变化");
      return;
    }

    this.audioPlayer.stopAndClear("检测到翻页，已停止旧音频");
    this.currentPageId = match.id;
    const content = await this.contentRepository.loadPageContent(
      match.id,
    );
    if (operationGeneration !== this.operationGeneration) return;
    this.currentPageIndex = content.page.index;
    this.ui.setPageStatus(content.page.id, content.page.index);
    this.ui.setWorkflowStatus("阅读中", "翻页成功，正在顺序加载音频");
    this.audioPlayer.replaceWithSegments(content.segments);
    this.matchTracker.reset();
    this.ui.appendLog(
      `🔄 已翻到第 ${content.page.index + 1} 页，音频队列已重建`,
      "success",
    );
  }

  /**
   * @param {{candidateId: string, consecutiveCount: number, stable: boolean}} stability
   * @returns {void}
   */
  showStability(stability) {
    const label = stability.stable ? "已稳定" : "等待稳定";
    this.ui.setWorkflowStatus(
      this.mode === "cover" ? "封面匹配" : "书页匹配",
      `${label} · ${stability.candidateId.slice(0, 10)}… · ${stability.consecutiveCount}/2`,
    );
  }

  /**
   * Stops all old work and returns to cover matching.
   * @returns {void}
   */
  switchBook() {
    this.operationGeneration += 1;
    this.audioPlayer.stopAndClear("换书：已停止音频并清空队列");
    this.mode = "cover";
    this.currentBookId = "";
    this.currentPageId = "";
    this.currentPageIndex = null;
    this.bookName = "";
    this.matchTracker.reset();
    this.lastOcrPayload = null;
    this.camera.clearBoxes();
    this.ui.setBookStatus("", "");
    this.ui.setPageStatus("", null);
    this.ui.setOcrTexts([]);
    this.updateModeStatus("封面匹配", "请将新绘本封面完整放入画面");
    this.ui.appendLog("📚 已进入换书流程，旧音频队列已清空", "info");
  }

  /**
   * @param {string} mode
   * @param {string} detail
   * @returns {void}
   */
  updateModeStatus(mode, detail) {
    this.ui.setWorkflowStatus(mode, detail);
  }

  /**
   * @returns {void}
   */
  dispose() {
    this.isRunning = false;
    window.clearInterval(this.loopTimer);
    this.ocrEngine.terminate();
  }
}

