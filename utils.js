'use strict';

/**
 * utils.js
 *
 * Small, dependency-free helper functions shared by parser.js, exporter.js
 * and index.js. Kept deliberately boring: no third-party libraries.
 */

const fs = require('fs');
const path = require('path');

/**
 * CapCut stores all timerange values (source_timerange / target_timerange)
 * in MICROSECONDS (1 second = 1,000,000). This was confirmed by inspecting
 * draft_content.json: a ~13.3s clip has source_timerange.duration = 13300000.
 */
const MICROSECONDS_PER_SECOND = 1000000;

/**
 * Convert a CapCut microsecond value to seconds (float).
 * @param {number} micros
 * @returns {number}
 */
function microsToSeconds(micros) {
  if (typeof micros !== 'number' || Number.isNaN(micros)) {
    return 0;
  }
  return micros / MICROSECONDS_PER_SECOND;
}

/**
 * Format a seconds value the way FFmpeg likes it for -ss / -t arguments:
 * a plain decimal string with microsecond precision, no scientific notation.
 * @param {number} seconds
 * @returns {string}
 */
function formatSecondsForFfmpeg(seconds) {
  // Guard against floating point noise (e.g. 13.299999999999999).
  return seconds.toFixed(6);
}

/**
 * Zero-pad a number to a fixed width. padNumber(7, 4) => "0007".
 * @param {number} num
 * @param {number} width
 * @returns {string}
 */
function padNumber(num, width) {
  const s = String(Math.trunc(num));
  if (s.length >= width) return s;
  return '0'.repeat(width - s.length) + s;
}

/**
 * Recursively ensure a directory exists (mkdir -p equivalent).
 * @param {string} dirPath
 */
function ensureDirSync(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

/**
 * Whether a file exists on disk (any type, not just regular files).
 * @param {string} filePath
 * @returns {boolean}
 */
function fileExistsSync(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.F_OK);
    return true;
  } catch (err) {
    return false;
  }
}

/**
 * Extract just the filename portion of a path, robust to both
 * Windows-style ("C:/Users/.../clip.mp4" or "C:\\Users\\...\\clip.mp4")
 * and POSIX-style paths, regardless of which OS this script runs on.
 * (We cannot rely on Node's `path` module alone because on Linux,
 * path.basename() does not understand backslashes, and CapCut project
 * files can contain either separator depending on platform.)
 * @param {string} p
 * @returns {string}
 */
function basenameCrossPlatform(p) {
  if (!p) return '';
  const normalized = p.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : p;
}

/**
 * Simple timestamped console logger namespace so output is consistent
 * and easy to scan while exporting hundreds of clips.
 */
const log = {
  info(msg) {
    console.log(msg);
  },
  success(msg) {
    console.log(`  [OK] ${msg}`);
  },
  warn(msg) {
    console.warn(`  [WARN] ${msg}`);
  },
  error(msg) {
    console.error(`  [ERROR] ${msg}`);
  },
  section(msg) {
    console.log(`\n${msg}`);
  },
};

module.exports = {
  MICROSECONDS_PER_SECOND,
  microsToSeconds,
  formatSecondsForFfmpeg,
  padNumber,
  ensureDirSync,
  fileExistsSync,
  basenameCrossPlatform,
  log,
};
