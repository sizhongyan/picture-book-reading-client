// @ts-check

/**
 * Persistent IndexedDB cache for OCR model files.
 * @module model-cache
 */

import {
  MODEL_CACHE_DATABASE_NAME,
  MODEL_CACHE_DATABASE_VERSION,
  MODEL_CACHE_STORE_NAME,
} from "./config.js";

/** @type {Promise<IDBDatabase|null>|null} */
let databasePromise = null;

/**
 * @returns {Promise<IDBDatabase|null>}
 */
function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve) => {
    if (!("indexedDB" in globalThis)) {
      resolve(null);
      return;
    }
    const request = indexedDB.open(
      MODEL_CACHE_DATABASE_NAME,
      MODEL_CACHE_DATABASE_VERSION,
    );
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(MODEL_CACHE_STORE_NAME)) {
        database.createObjectStore(MODEL_CACHE_STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
  return databasePromise;
}

/**
 * @param {IDBRequest<unknown>} request
 * @returns {Promise<unknown>}
 */
function requestResult(request) {
  return new Promise((resolve) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

/**
 * @param {IDBTransaction} transaction
 * @returns {Promise<void>}
 */
function transactionComplete(transaction) {
  return new Promise((resolve) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => resolve();
    transaction.onabort = () => resolve();
  });
}

/**
 * @param {string} key
 * @param {string} url
 * @returns {Promise<ArrayBuffer|null>}
 */
async function readCachedModel(key, url) {
  const database = await openDatabase();
  if (!database) return null;
  const transaction = database.transaction(MODEL_CACHE_STORE_NAME, "readonly");
  const record = await requestResult(
    transaction.objectStore(MODEL_CACHE_STORE_NAME).get(key),
  );
  if (record instanceof ArrayBuffer) return record;
  if (!record || record.url !== url) return null;
  return record.buffer instanceof ArrayBuffer ? record.buffer : null;
}

/**
 * @param {string} key
 * @param {string} url
 * @param {ArrayBuffer} buffer
 * @returns {Promise<void>}
 */
async function writeCachedModel(key, url, buffer) {
  const database = await openDatabase();
  if (!database) return;
  const transaction = database.transaction(MODEL_CACHE_STORE_NAME, "readwrite");
  transaction.objectStore(MODEL_CACHE_STORE_NAME).put({
    key,
    url,
    buffer,
    cachedAt: Date.now(),
  });
  await transactionComplete(transaction);
}

/**
 * @param {Response} response
 * @param {(loadedBytes: number, totalBytes: number) => void} onProgress
 * @returns {Promise<ArrayBuffer>}
 */
async function readResponseWithProgress(response, onProgress) {
  const declaredLength = Number(response.headers.get("content-length"));
  const totalBytes = Number.isFinite(declaredLength) ? declaredLength : 0;
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    onProgress(buffer.byteLength, buffer.byteLength);
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let loadedBytes = 0;
  onProgress(0, totalBytes);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loadedBytes += value.byteLength;
    onProgress(loadedBytes, totalBytes);
  }
  const merged = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.buffer;
}

/**
 * Loads a model from IndexedDB or downloads it once and caches it.
 * @param {{key: string, label: string, url: string}} definition
 * @param {(loadedBytes: number, totalBytes: number) => void} onProgress
 * @returns {Promise<{buffer: ArrayBuffer, cached: boolean}>}
 */
export async function loadModel(definition, onProgress) {
  const cachedBuffer = await readCachedModel(definition.key, definition.url);
  if (cachedBuffer) {
    onProgress(cachedBuffer.byteLength, cachedBuffer.byteLength);
    return { buffer: cachedBuffer, cached: true };
  }

  const response = await fetch(definition.url);
  if (!response.ok) {
    throw new Error(`${definition.label} 下载失败（HTTP ${response.status}）`);
  }
  const buffer = await readResponseWithProgress(response, onProgress);
  await writeCachedModel(definition.key, definition.url, buffer);
  return { buffer, cached: false };
}
