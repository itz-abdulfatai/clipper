#!/usr/bin/env node
'use strict';

/**
 * index.js
 *
 * CLI entry point. Reads a flattened CapCut draft_content.json, walks the
 * timeline in order, and exports every clip to individual video files via
 * FFmpeg.
 *
 * Usage:
 *   node index.js
 *   node index.js "path\to\draft_content.json"
 *   node index.js "path\to\draft_content.json" "path\to\output\folder"
 *
 * If no arguments are given, the constants below are used.
 */

const path = require('path');
const { loadDraft, parseTimeline } = require('./parser');
const { exportClip } = require('./exporter');
const { ensureDirSync, log } = require('./utils');

// ---------------------------------------------------------------------
// CONFIGURATION
// ---------------------------------------------------------------------

/** Path to the flattened CapCut draft_content.json. */
const DEFAULT_DRAFT_PATH = 'draft_content.json';

/** Where exported clips are written. */
const DEFAULT_OUTPUT_DIR = 'C:\\Users\\abdul\\Videos\\funny clips\\viral\\couple\\cut';

/** Absolute path to ffmpeg.exe -- PATH is intentionally not relied upon. */
const FFMPEG_PATH = 'C:\\ffmpeg\\bin\\ffmpeg.exe';

/**
 * QUALITY MODE
 * false = lossless stream copy (-c copy). Fast, but cuts snap to the
 *         nearest keyframe, which can make clip start points slightly off.
 * true  = re-encode with -c:v libx264 -crf 18 -preset fast. Frame-accurate
 *         cuts, slower, small quality loss (crf 18 is visually near-lossless).
 *
 * See the big comment block at the top of exporter.js for full details.
 * Flip this to `true` if you notice `-c copy` exports starting/ending at
 * the wrong point.
 */
const REENCODE = true;
console.log(" i made reencode to be true so if quality is fucked you can come and make it false");


// ---------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------

function main() {
  const argv = process.argv.slice(2);
  const draftPath = path.resolve(argv[0] || DEFAULT_DRAFT_PATH);
  const outputDir = argv[1] || DEFAULT_OUTPUT_DIR;

  log.info(`CapCut Clip Exporter`);
  log.info(`Draft:  ${draftPath}`);
  log.info(`Output: ${outputDir}`);
  log.info(`FFmpeg: ${FFMPEG_PATH}`);
  log.info(`Mode:   ${REENCODE ? 're-encode (libx264 crf18 preset fast)' : 'lossless stream copy (-c copy)'}`);

  let draft;
  try {
    draft = loadDraft(draftPath);
  } catch (err) {
    log.error(`Failed to load draft: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  const clips = parseTimeline(draft);

  if (clips.length === 0) {
    log.error('No clips were found on any video track. Nothing to export.');
    process.exitCode = 1;
    return;
  }

  try {
    ensureDirSync(outputDir);
  } catch (err) {
    log.error(`Could not create output directory "${outputDir}": ${err.message}`);
    process.exitCode = 1;
    return;
  }

  log.info(`\nFound ${clips.length} clip(s) on the timeline. Starting export...\n`);

  const tally = {
    exported: 0,
    skipped: 0,
    missing_source: 0,
    unresolved_material: 0,
    ffmpeg_failed: 0,
  };

  const total = clips.length;
  clips.forEach((clip, i) => {
    const index = i + 1; // 1-based, matches filename numbering
    const status = exportClip(clip, index, total, {
      outputDir,
      ffmpegPath: FFMPEG_PATH,
      reencode: REENCODE,
    });
    if (Object.prototype.hasOwnProperty.call(tally, status)) {
      tally[status] += 1;
    }
  });

  log.section('Done.');
  log.info(`  Exported:            ${tally.exported}`);
  log.info(`  Skipped (existing):  ${tally.skipped}`);
  log.info(`  Missing source file: ${tally.missing_source}`);
  log.info(`  Unresolved material: ${tally.unresolved_material}`);
  log.info(`  FFmpeg failures:     ${tally.ffmpeg_failed}`);
  log.info(`  Total on timeline:   ${total}`);

  if (tally.missing_source > 0 || tally.unresolved_material > 0 || tally.ffmpeg_failed > 0) {
    log.info(`\nSome clips could not be exported. See [ERROR] lines above for details.`);
  }
}

main();
