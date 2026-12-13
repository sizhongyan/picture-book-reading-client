// @ts-check

/**
 * Cancellable, strictly sequential audio download and playback pipeline.
 * @module audio-player
 */

/**
 * @typedef {import("./content-loader.js").AudioSegment} AudioSegment
 * @typedef {{segment: AudioSegment, blobUrl: string, status: "ready"|"playing"}} Track
 * @typedef {Object} AudioPlayerState
 * @property {number} downloadIndex
 * @property {number} downloadedCount
 * @property {number} queuedCount
 * @property {number} totalCount
 * @property {string} statusText
 * @property {boolean} isPlaying
 */

export class AudioPlayer {
  /**
   * @param {HTMLAudioElement} audioElement
   * @param {import("./api-client.js").ApiClient} apiClient
   * @param {(state: AudioPlayerState) => void} onStateChanged
   */
  constructor(audioElement, apiClient, onStateChanged) {
    this.audioElement = audioElement;
    this.apiClient = apiClient;
    this.onStateChanged = onStateChanged;
    /** @type {Track[]} */
    this.queue = [];
    /** @type {Track|null} */
    this.currentTrack = null;
    /** @type {AbortController|null} */
    this.downloadController = null;
    this.sessionToken = 0;
    this.totalCount = 0;
    this.downloadedCount = 0;
    this.downloadIndex = 0;
    this.statusText = "等待页面识别";
    this.isPlaying = false;
    this.audioElement.addEventListener("ended", this.handleEnded);
    this.audioElement.addEventListener("error", this.handleAudioError);
  }

  /**
   * Stops old audio before beginning the new page's downloads.
   * @param {AudioSegment[]} segments
   * @returns {void}
   */
  replaceWithSegments(segments) {
    this.stopAndClear(segments.length ? "正在准备讲解音频" : "本页没有音频");
    if (!segments.length) return;
    this.totalCount = segments.length;
    this.sessionToken += 1;
    const token = this.sessionToken;
    this.downloadController = new AbortController();
    void this.downloadSequentially(segments, token);
  }

  /**
   * Downloads exactly one audio segment at a time.
   * @param {AudioSegment[]} segments
   * @param {number} token
   * @returns {Promise<void>}
   */
  async downloadSequentially(segments, token) {
    try {
      for (let index = 0; index < segments.length; index += 1) {
        if (token !== this.sessionToken) return;
        this.downloadIndex = index + 1;
        this.statusText = `正在下载音频 ${index + 1}/${segments.length}`;
        this.notify();
        const blob = await this.apiClient.downloadAudio(
          segments[index].audioId,
          this.downloadController?.signal,
        );
        if (token !== this.sessionToken) return;
        this.queue.push({
          segment: segments[index],
          blobUrl: URL.createObjectURL(blob),
          status: "ready",
        });
        this.downloadedCount = index + 1;
        this.statusText = `${index + 1}/${segments.length} · 已顺序下载`;
        this.notify();
        this.tryStartNext();
      }
      if (token === this.sessionToken && !this.currentTrack) {
        this.statusText = "全部音频下载完成";
        this.notify();
      }
    } catch (error) {
      if (error?.name !== "AbortError" && token === this.sessionToken) {
        this.statusText = `音频下载失败：${error.message}`;
        this.notify();
      }
    }
  }

  /**
   * @returns {void}
   */
  tryStartNext() {
    if (this.currentTrack || !this.queue.length) return;
    const track = this.queue.shift();
    if (!track) return;
    this.currentTrack = track;
    track.status = "playing";
    this.audioElement.src = track.blobUrl;
    this.isPlaying = true;
    this.statusText = `正在播放场景 ${track.segment.sceneIndex + 1} · 片段 ${
      track.segment.audioIndex + 1
    }`;
    this.notify();
    this.audioElement.play().catch(this.handlePlaybackRejected);
  }

  /**
   * @returns {Promise<void>}
   */
  async resume() {
    if (this.currentTrack) {
      await this.audioElement.play();
      return;
    }
    this.tryStartNext();
  }

  /**
   * @returns {void}
   */
  handleEnded = () => {
    if (!this.currentTrack) return;
    URL.revokeObjectURL(this.currentTrack.blobUrl);
    this.currentTrack = null;
    this.isPlaying = false;
    this.tryStartNext();
    if (!this.currentTrack && !this.queue.length) {
      this.statusText = "本页讲解播放完成";
    }
    this.notify();
  };

  /**
   * @returns {void}
   */
  handleAudioError = () => {
    if (this.currentTrack) URL.revokeObjectURL(this.currentTrack.blobUrl);
    this.currentTrack = null;
    this.isPlaying = false;
    this.statusText = "音频格式或播放失败，继续下一段";
    this.notify();
    this.tryStartNext();
  };

  /**
   * @param {Error} error
   * @returns {void}
   */
  handlePlaybackRejected = (error) => {
    this.isPlaying = false;
    this.statusText = `点击“继续播放”开始音频（${error.message}）`;
    this.notify();
  };

  /**
   * @param {string} [statusText="已清空旧音频"]
   * @returns {void}
   */
  stopAndClear(statusText = "已清空旧音频") {
    this.sessionToken += 1;
    this.downloadController?.abort();
    this.downloadController = null;
    this.audioElement.pause();
    this.audioElement.removeAttribute("src");
    this.audioElement.load();
    for (const track of this.queue) URL.revokeObjectURL(track.blobUrl);
    if (this.currentTrack) URL.revokeObjectURL(this.currentTrack.blobUrl);
    this.queue = [];
    this.currentTrack = null;
    this.isPlaying = false;
    this.totalCount = 0;
    this.downloadedCount = 0;
    this.downloadIndex = 0;
    this.statusText = statusText;
    this.notify();
  }

  /**
   * @returns {AudioPlayerState}
   */
  getState() {
    return {
      downloadIndex: this.downloadIndex,
      downloadedCount: this.downloadedCount,
      queuedCount: this.queue.length,
      totalCount: this.totalCount,
      statusText: this.statusText,
      isPlaying: this.isPlaying,
    };
  }

  /**
   * @returns {void}
   */
  notify() {
    this.onStateChanged(this.getState());
  }

  /**
   * @returns {void}
   */
  dispose() {
    this.stopAndClear("音频播放器已关闭");
    this.audioElement.removeEventListener("ended", this.handleEnded);
    this.audioElement.removeEventListener("error", this.handleAudioError);
  }
}

