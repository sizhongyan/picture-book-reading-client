// @ts-check

/**
 * Ordered book, page, scene, and audio metadata loading.
 * @module content-loader
 */

/**
 * @typedef {Object} AudioSegment
 * @property {string} audioId
 * @property {number} sceneIndex
 * @property {number} audioIndex
 */

/**
 * @typedef {Object} PageContent
 * @property {import("./api-client.js").PageResponse} page
 * @property {AudioSegment[]} segments
 */

export class ContentRepository {
  /**
   * @param {import("./api-client.js").ApiClient} apiClient
   */
  constructor(apiClient) {
    this.apiClient = apiClient;
  }

  /**
   * @param {string} bookId
   * @param {AbortSignal} [signal]
   * @returns {Promise<PageContent & {book: import("./api-client.js").BookResponse}>}
   */
  async loadCoverContent(bookId, signal) {
    const book = await this.apiClient.getBook(bookId, signal);
    const pageContent = await this.loadPageContent(book.cover, signal);
    return { book, ...pageContent };
  }

  /**
   * @param {string} pageId
   * @param {AbortSignal} [signal]
   * @returns {Promise<PageContent>}
   */
  async loadPageContent(pageId, signal) {
    const page = await this.apiClient.getPage(pageId, signal);
    const scenes = [];
    for (const sceneId of page.scene_ids) {
      scenes.push(await this.apiClient.getScene(sceneId, signal));
    }
    return { page, segments: createOrderedAudioSegments(scenes) };
  }
}

/**
 * @param {import("./api-client.js").SceneResponse[]} scenes
 * @returns {AudioSegment[]}
 */
export function createOrderedAudioSegments(scenes) {
  const orderedScenes = [...scenes].sort(
    (left, right) => left.index - right.index,
  );
  const segments = [];
  for (const scene of orderedScenes) {
    scene.audio_ids.forEach((audioId, audioIndex) => {
      segments.push({
        audioId,
        sceneIndex: scene.index,
        audioIndex,
      });
    });
  }
  return segments;
}
