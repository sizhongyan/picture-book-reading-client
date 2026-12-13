// @ts-check

/**
 * Rejects transient OCR match results until the same ID appears consecutively.
 * @module match-stability
 */

import { REQUIRED_STABLE_MATCHES } from "./config.js";

export class StableMatchTracker {
  /**
   * @param {number} [requiredCount=REQUIRED_STABLE_MATCHES]
   */
  constructor(requiredCount = REQUIRED_STABLE_MATCHES) {
    this.requiredCount = requiredCount;
    this.candidateId = "";
    this.consecutiveCount = 0;
  }

  /**
   * @param {string} candidateId
   * @returns {{stable: boolean, consecutiveCount: number, candidateId: string}}
   */
  observe(candidateId) {
    if (!candidateId) return this.reset();
    if (candidateId === this.candidateId) {
      this.consecutiveCount += 1;
    } else {
      this.candidateId = candidateId;
      this.consecutiveCount = 1;
    }
    return {
      stable: this.consecutiveCount >= this.requiredCount,
      consecutiveCount: this.consecutiveCount,
      candidateId: this.candidateId,
    };
  }

  /**
   * @returns {{stable: false, consecutiveCount: 0, candidateId: ""}}
   */
  reset() {
    this.candidateId = "";
    this.consecutiveCount = 0;
    return { stable: false, consecutiveCount: 0, candidateId: "" };
  }
}

