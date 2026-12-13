// @ts-check

/**
 * Main-thread facade for the bundled PP-OCR Web Worker.
 * @module ocr-engine
 */

/** @typedef {{x: number, y: number, width: number, height: number, text: string, score: number}} OcrBox */
/** @typedef {{resolve: (boxes: OcrBox[]) => void, reject: (error: Error) => void}} PendingRequest */

export class OcrEngine {
  constructor() {
    /** @type {Worker|null} */
    this.worker = null;
    this.nextRequestId = 1;
    /** @type {Map<number, PendingRequest>} */
    this.pendingRequests = new Map();
    /** @type {((message: MessageEvent) => void)|null} */
    this.messageHandler = null;
    /** @type {((message: MessageEvent) => void)|null} */
    this.readyHandler = null;
  }

  /**
   * @param {ArrayBuffer} detectionModel
   * @param {ArrayBuffer} recognitionModel
   * @returns {Promise<void>}
   */
  async initialize(detectionModel, recognitionModel) {
    this.terminate();
    this.worker = new Worker(
      new URL("../assets/ocr-worker.js", import.meta.url),
      { type: "module" },
    );
    this.bindWorkerEvents();

    const readyPromise = new Promise((resolve, reject) => {
      const timeoutId = window.setTimeout(() => {
        reject(new Error("OCR 引擎初始化超时"));
      }, 90_000);
      this.readyHandler = (message) => {
        if (message.data?.type === "ready") {
          window.clearTimeout(timeoutId);
          resolve();
        }
        if (message.data?.type === "error" && !message.data.id) {
          window.clearTimeout(timeoutId);
          reject(new Error(message.data.error || "OCR 引擎初始化失败"));
        }
      };
      this.worker?.addEventListener("message", this.readyHandler);
    });

    this.worker.postMessage(
      {
        type: "init",
        detection: detectionModel,
        recognition: recognitionModel,
      },
      [detectionModel, recognitionModel],
    );
    await readyPromise;
    if (this.readyHandler && this.worker) {
      this.worker.removeEventListener("message", this.readyHandler);
    }
    this.readyHandler = null;
  }

  /**
   * @param {ImageData} imageData
   * @returns {Promise<OcrBox[]>}
   */
  async recognize(imageData) {
    if (!this.worker) throw new Error("OCR 引擎尚未初始化");
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    return new Promise((resolve, reject) => {
      const timeoutId = window.setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error("OCR 识别超时"));
      }, 25_000);
      this.pendingRequests.set(requestId, {
        resolve: (boxes) => {
          window.clearTimeout(timeoutId);
          resolve(boxes);
        },
        reject: (error) => {
          window.clearTimeout(timeoutId);
          reject(error);
        },
      });
      this.worker?.postMessage({
        type: "recognize",
        id: requestId,
        image: imageData,
        part: 0,
        parts: 1,
      });
    });
  }

  /**
   * @returns {void}
   */
  bindWorkerEvents() {
    this.messageHandler = (message) => {
      if (message.data?.type !== "result") return;
      const request = this.pendingRequests.get(message.data.id);
      if (!request) return;
      this.pendingRequests.delete(message.data.id);
      request.resolve(message.data.boxes ?? []);
    };
    this.worker?.addEventListener("message", this.messageHandler);
    this.worker?.addEventListener("error", this.handleWorkerError);
  }

  /**
   * @param {ErrorEvent} event
   * @returns {void}
   */
  handleWorkerError = (event) => {
    const error = new Error(event.message || "OCR Worker 运行失败");
    for (const request of this.pendingRequests.values()) request.reject(error);
    this.pendingRequests.clear();
  };

  /**
   * @returns {void}
   */
  terminate() {
    if (this.worker && this.messageHandler) {
      this.worker.removeEventListener("message", this.messageHandler);
    }
    this.worker?.terminate();
    this.worker = null;
    this.messageHandler = null;
    this.readyHandler = null;
    for (const request of this.pendingRequests.values()) {
      request.reject(new Error("OCR 引擎已关闭"));
    }
    this.pendingRequests.clear();
  }
}

