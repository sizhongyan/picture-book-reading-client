// @ts-check

/**
 * Chinese word segmentation and word-frequency calculation.
 * @module word-frequency
 */

import initializeJieba, { split } from "../vendor/jieba/jieba.js";

/** @type {Promise<void>|null} */
let initializationPromise = null;
const WORD_CHARACTER_PATTERN = /[\p{L}\p{N}]/u;
const MARKDOWN_IMAGE_PATTERN = /!\[[^\]]*\]\([^)]*\)/g;
const MARKDOWN_LINK_PATTERN = /\[([^\]]*)\]\([^)]*\)/g;
const HTML_TAG_PATTERN = /<[^>]+>/g;
const CHINESE_RUN_PATTERN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
const ENGLISH_RUN_PATTERN = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;

/**
 * @returns {Promise<void>}
 */
export function initializeWordSegmenter() {
  if (!initializationPromise) {
    initializationPromise = initializeJieba().then(() => undefined);
  }
  return initializationPromise;
}

/**
 * @param {string[]} texts
 * @returns {Promise<Record<string, number>>}
 */
export async function buildWordFrequency(texts) {
  await initializeWordSegmenter();
  return computeWordFrequency(texts);
}

/**
 * @param {string[]} texts
 * @returns {Record<string, number>}
 */
export function computeWordFrequency(texts) {
  const joinedText = (texts ?? [])
    .filter((text) => typeof text === "string")
    .join("\n");
  if (!joinedText.trim()) return {};

  const normalizedText = joinedText
    .replace(MARKDOWN_IMAGE_PATTERN, " ")
    .replace(MARKDOWN_LINK_PATTERN, "$1")
    .replace(HTML_TAG_PATTERN, " ");
  const frequency = Object.create(null);

  for (const chineseRun of normalizedText.match(CHINESE_RUN_PATTERN) ?? []) {
    for (const token of split(chineseRun, { mode: "Default", hmm: true })) {
      addTokenFrequency(frequency, String(token));
    }
  }
  for (const englishRun of normalizedText.match(ENGLISH_RUN_PATTERN) ?? []) {
    addTokenFrequency(frequency, englishRun);
  }
  return { ...frequency };
}

/**
 * @param {Record<string, number>} frequency
 * @param {string} rawToken
 * @returns {void}
 */
function addTokenFrequency(frequency, rawToken) {
  const token = rawToken.trim();
  if (!token || !WORD_CHARACTER_PATTERN.test(token)) return;
  const normalizedToken = /^[A-Za-z]/.test(token) ? token.toLowerCase() : token;
  frequency[normalizedToken] = (frequency[normalizedToken] ?? 0) + 1;
}

