// @ts-check

/**
 * DOM rendering for workflow status, OCR text, and audio diagnostics.
 * @module workflow-ui
 */

/**
 * @param {string} elementId
 * @returns {HTMLElement}
 */
function requireElement(elementId) {
  const element = document.getElementById(elementId);
  if (!element) throw new Error(`缺少页面元素：${elementId}`);
  return element;
}

/**
 * @param {string} message
 * @param {"info"|"success"|"warn"|"error"} [type="info"]
 * @returns {void}
 */
export function appendLog(message, type = "info") {
  const container = requireElement("logContainer");
  const entry = document.createElement("div");
  const time = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  entry.className = `log-entry log-${type}`;
  entry.textContent = `[${time}] ${message}`;
  container.appendChild(entry);
  while (container.childElementCount > 80) container.firstElementChild?.remove();
  container.scrollTop = container.scrollHeight;
}

/** @returns {void} */
export function clearLogs() {
  requireElement("logContainer").replaceChildren();
}

/**
 * @param {string} text
 * @param {"pending"|"ready"|"error"} [status="pending"]
 * @returns {void}
 */
export function setModelStatus(text, status = "pending") {
  requireElement("modelStatusText").textContent = text;
  requireElement("modelStatusCard").dataset.state = status;
}

/**
 * @param {number} completed
 * @param {number} total
 * @returns {void}
 */
export function setModelProgress(completed, total) {
  const percentage = total > 0 ? Math.min(100, (completed / total) * 100) : 0;
  /** @type {HTMLElement} */ (
    requireElement("modelProgressFill")
  ).style.width = `${percentage}%`;
}

/**
 * @param {string} mode
 * @param {string} detail
 * @returns {void}
 */
export function setWorkflowStatus(mode, detail) {
  requireElement("workflowMode").textContent = mode;
  requireElement("workflowDetail").textContent = detail;
}

/**
 * @param {string} bookId
 * @param {string} bookName
 * @returns {void}
 */
export function setBookStatus(bookId, bookName = "") {
  requireElement("bookStatus").textContent = bookId
    ? bookName || `${bookId.slice(0, 10)}…`
    : "未识别";
}

/**
 * @param {string} pageId
 * @param {number|null} pageIndex
 * @returns {void}
 */
export function setPageStatus(pageId, pageIndex = null) {
  requireElement("pageStatus").textContent = pageId
    ? pageIndex === -1
      ? "封面"
      : pageIndex === null
      ? `${pageId.slice(0, 10)}…`
      : `第 ${pageIndex + 1} 页`
    : "未识别";
}

/**
 * @param {string[]} texts
 * @returns {void}
 */
export function setOcrTexts(texts) {
  const list = requireElement("ocrTextList");
  list.replaceChildren();
  if (!texts.length) {
    const empty = document.createElement("li");
    empty.className = "empty-text";
    empty.textContent = "对准书页后，识别到的文字会显示在这里";
    list.appendChild(empty);
    return;
  }
  for (const text of texts) {
    const item = document.createElement("li");
    item.textContent = text;
    list.appendChild(item);
  }
}

/**
 * @param {import("./audio-player.js").AudioPlayerState} state
 * @returns {void}
 */
export function setAudioState(state) {
  requireElement("audioStatusText").textContent = state.statusText;
  requireElement("audioDownloadCount").textContent =
    `${state.downloadedCount}/${state.totalCount}`;
  requireElement("audioQueueCount").textContent = String(state.queuedCount);
  requireElement("audioIndicator").dataset.playing = String(state.isPlaying);
}

/**
 * @param {string} message
 * @param {"idle"|"running"|"error"} [state="idle"]
 * @returns {void}
 */
export function setCameraStatus(message, state = "idle") {
  requireElement("cameraStatusText").textContent = message;
  requireElement("cameraStatus").dataset.state = state;
}

