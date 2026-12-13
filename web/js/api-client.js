// @ts-check

/**
 * Single-origin HTTP client. Keeping every API, image, and audio request on
 * one origin lets Chromium reuse its HTTP/2 or keep-alive connection.
 * @module api-client
 */

import { API_PREFIX } from "./config.js";

/**
 * @typedef {Object} BookResponse
 * @property {string} id
 * @property {string|null} name
 * @property {string} cover
 * @property {string[]} page_ids
 */

/**
 * @typedef {Object} PageResponse
 * @property {string} id
 * @property {number} index
 * @property {string|null} image_id
 * @property {string[]} scene_ids
 */

/**
 * @typedef {Object} SceneResponse
 * @property {string} id
 * @property {number} index
 * @property {string} detail
 * @property {string} desc
 * @property {number[]} bbox_2d
 * @property {string[]} audio_ids
 */

/**
 * @typedef {Object} MatchResponse
 * @property {string} id
 * @property {number} textScore
 * @property {number} vectorDistance
 */

export class ApiClient {
  /**
   * @param {string} baseUrl
   */
  constructor(baseUrl) {
    this.baseUrl = new URL(baseUrl).origin;
  }

  /**
   * Warms the shared TLS connection without changing the API origin.
   * @returns {Promise<void>}
   */
  async warmUp() {
    try {
      await fetch(this.buildUrl("/books"), {
        method: "GET",
        cache: "no-store",
      });
    } catch {
      // Warm-up is an optimization and must not block the application.
    }
  }

  /**
   * @param {Blob} imageBlob
   * @param {string[]} texts
   * @param {Record<string, number>} wordFrequency
   * @param {AbortSignal} [signal]
   * @returns {Promise<MatchResponse>}
   */
  async matchBookCover(imageBlob, texts, wordFrequency, signal) {
    return this.matchCoverOrPage(
      this.buildUrl("/books/cover-matches"),
      imageBlob,
      texts,
      wordFrequency,
      "bookId",
      signal,
    );
  }

  /**
   * @param {string} bookId
   * @param {Blob} imageBlob
   * @param {string[]} texts
   * @param {Record<string, number>} wordFrequency
   * @param {AbortSignal} [signal]
   * @returns {Promise<MatchResponse>}
   */
  async matchBookPage(bookId, imageBlob, texts, wordFrequency, signal) {
    const path = `/books/${encodeURIComponent(bookId)}/page-matches`;
    return this.matchCoverOrPage(
      this.buildUrl(path),
      imageBlob,
      texts,
      wordFrequency,
      "pageId",
      signal,
    );
  }

  /**
   * @param {string} bookId
   * @param {AbortSignal} [signal]
   * @returns {Promise<BookResponse>}
   */
  async getBook(bookId, signal) {
    return /** @type {BookResponse} */ (
      await this.requestData(`/books/${encodeURIComponent(bookId)}`, signal)
    );
  }

  /**
   * @param {string} pageId
   * @param {AbortSignal} [signal]
   * @returns {Promise<PageResponse>}
   */
  async getPage(pageId, signal) {
    return /** @type {PageResponse} */ (
      await this.requestData(`/pages/${encodeURIComponent(pageId)}`, signal)
    );
  }

  /**
   * @param {string} sceneId
   * @param {AbortSignal} [signal]
   * @returns {Promise<SceneResponse>}
   */
  async getScene(sceneId, signal) {
    return /** @type {SceneResponse} */ (
      await this.requestData(`/scenes/${encodeURIComponent(sceneId)}`, signal)
    );
  }

  /**
   * @param {string} audioId
   * @param {AbortSignal} [signal]
   * @returns {Promise<Blob>}
   */
  async downloadAudio(audioId, signal) {
    const response = await fetch(this.audioUrl(audioId), { signal });
    if (!response.ok) {
      throw new Error(await this.formatHttpError(response));
    }
    return response.blob();
  }

  /**
   * @param {string} audioId
   * @returns {string}
   */
  audioUrl(audioId) {
    return this.buildUrl(`/audios/${encodeURIComponent(audioId)}`);
  }

  /**
   * @param {string} path
   * @returns {string}
   */
  buildUrl(path) {
    return `${this.baseUrl}${API_PREFIX}${path}`;
  }

  /**
   * @param {string} url
   * @param {Blob} imageBlob
   * @param {string[]} texts
   * @param {Record<string, number>} wordFrequency
   * @param {"bookId"|"pageId"} identifierField
   * @param {AbortSignal} [signal]
   * @returns {Promise<MatchResponse>}
   */
  async matchCoverOrPage(
    url,
    imageBlob,
    texts,
    wordFrequency,
    identifierField,
    signal,
  ) {
    const formData = new FormData();
    formData.append("imageBytes", imageBlob, "frame.jpg");
    formData.append("flattened", "false");
    formData.append("wordFrequency", JSON.stringify(wordFrequency));
    for (const text of texts) formData.append("texts", text);

    const response = await fetch(url, { method: "POST", body: formData, signal });
    if (!response.ok) {
      throw new Error(await this.formatHttpError(response));
    }
    const payload = await response.json();
    const match = payload.data;
    const identifier = match?.[identifierField];
    if (typeof identifier !== "string" || !identifier) {
      throw new Error("匹配响应缺少有效 ID");
    }
    return {
      id: identifier,
      textScore: Number(match.textScore) || 0,
      vectorDistance: Number(match.vectorDistance) || 0,
    };
  }

  /**
   * @param {string} path
   * @param {AbortSignal} [signal]
   * @returns {Promise<unknown>}
   */
  async requestData(path, signal) {
    const response = await fetch(this.buildUrl(path), { signal });
    if (!response.ok) {
      throw new Error(await this.formatHttpError(response));
    }
    const payload = await response.json();
    if (!payload.data) throw new Error("服务端响应缺少 data");
    return payload.data;
  }

  /**
   * @param {Response} response
   * @returns {Promise<string>}
   */
  async formatHttpError(response) {
    try {
      const payload = await response.json();
      if (payload.detail) return `HTTP ${response.status} · ${payload.detail}`;
    } catch {
      // The response may be plain text or empty.
    }
    return `HTTP ${response.status}`;
  }
}
