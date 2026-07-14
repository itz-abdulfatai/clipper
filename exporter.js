'use strict';

/**
 * exporter.js
 *
 * Turns a single parsed clip descriptor (see parser.js) into an FFmpeg
 * export, handling:
 *   - filename generation (NNNN_originalname.ext, preserving timeline order)
 *   - skip-if-exists
 *   - missing source file handling (log + continue, never throw)
 *   - lossless "-c copy" export, with a clearly marked switch to re-encode
 */

const path = require('path');
const { spawnSync } = require('child_process');
const {
  microsToSeconds,
  formatSecondsForFfmpeg,
  padNumber,
  fileExistsSync,
  log,
} = require('./utils');

/**
 * ---------------------------------------------------------------------
 * QUALITY MODE SWITCH
 * ---------------------------------------------------------------------
 * `-c copy` (stream copy) is lossless and fast, but it can only cut on
 * keyframes. If your exported clips start a fraction of a second early
 * or late compared to what you cut in CapCut, that's why: the nearest
 * keyframe before your cut point is being used as the actual start.
 *
 * To fix this, re-encode instead of stream-copying. Two ways to do that,
 * both supported here:
 *
 *   1. Pass `reencode: true` when calling exportClip() (index.js exposes
 *      this as a top-level constant, REENCODE, that you can flip to true).
 *
 *   2. Or just edit buildFfmpegArgs() below directly.
 *
 * The re-encode args used are exactly what was requested:
 *   -c:v libx264 -crf 18 -preset fast
 * Audio is re-encoded with AAC alongside it (copying audio while
 * re-encoding video is possible but re-muxing audio next to a re-cut
 * video stream is more robust, especially across odd source formats).
 * ---------------------------------------------------------------------
 */

/**
 * Build the output filename for a clip: NNNN_originalfilename.ext
 * @param {number} index 1-based timeline position
 * @param {string} sourceFilename original filename from the source material
 * @returns {string}
 */
function buildOutputFilename(index, sourceFilename) {
  const prefix = padNumber(index, 4);
  const safeName = sourceFilename && sourceFilename.trim() ? sourceFilename : 'unknown_source.mp4';
  return `${prefix}_${safeName}`;
}

/**
 * Build the FFmpeg argument list for a single clip export.
 *
 * @param {object} opts
 * @param {string} opts.sourcePath absolute path to the original source video
 * @param {number} opts.startSeconds source_timerange.start, in seconds
 * @param {number} opts.durationSeconds source_timerange.duration, in seconds
 * @param {string} opts.outputPath absolute output file path
 * @param {boolean} opts.reencode false = stream copy (default), true = re-encode
 * @returns {string[]} argv (without the ffmpeg executable itself)
 */
function buildFfmpegArgs({ sourcePath, startSeconds, durationSeconds, outputPath, reencode }) {
  const ss = formatSecondsForFfmpeg(startSeconds);
  const t = formatSecondsForFfmpeg(durationSeconds);

  if (!reencode) {
    // --- LOSSLESS MODE (default) ---
    // -ss before -i: fast seek. Combined with -c copy this snaps to the
    // nearest preceding keyframe, which is the "inaccurate cut" tradeoff
    // documented above.
    return [
      '-y',
      '-ss', ss,
      '-i', sourcePath,
      '-t', t,
      '-c', 'copy',
      '-avoid_negative_ts', 'make_zero',
      outputPath,
    ];
  }

  // --- RE-ENCODE MODE (frame accurate) ---
  // -ss before -i still gives a fast approximate seek; putting -i first
  // would be frame-accurate but far slower to decode through, especially
  // for clips located deep into a long source file. Because we are
  // re-encoding (not stream copying) here, FFmpeg decodes/re-encodes from
  // the seek point, so accuracy is governed by the encoder, not keyframes,
  // and this stays both fast AND accurate.
  return [
    '-y',
    '-ss', ss,
    '-i', sourcePath,
    '-t', t,
    '-c:v', 'libx264',
    '-crf', '18',
    '-preset', 'fast',
    '-c:a', 'aac',
    '-b:a', '192k',
    outputPath,
  ];
}

/**
 * Run ffmpeg synchronously with the given args.
 * @param {string} ffmpegPath absolute path to ffmpeg.exe
 * @param {string[]} args
 * @returns {{success: boolean, stderr: string, code: number|null}}
 */
function runFfmpeg(ffmpegPath, args) {
  const result = spawnSync(ffmpegPath, args, {
    encoding: 'utf8',
    windowsHide: true,
  });

  if (result.error) {
    return {
      success: false,
      stderr: result.error.message,
      code: null,
    };
  }

  return {
    success: result.status === 0,
    stderr: result.stderr || '',
    code: result.status,
  };
}

/**
 * Export a single clip. Never throws -- all failure modes are reported and
 * the function returns a status string so the caller (index.js) can tally
 * results and keep going.
 *
 * @param {object} clip clip descriptor from parser.parseTimeline()
 * @param {number} index 1-based position in the timeline
 * @param {number} total total number of clips being exported
 * @param {object} options
 * @param {string} options.outputDir
 * @param {string} options.ffmpegPath
 * @param {boolean} options.reencode
 * @returns {'exported'|'skipped'|'missing_source'|'unresolved_material'|'ffmpeg_failed'}
 */
function exportClip(clip, index, total, options) {
  const { outputDir, ffmpegPath, reencode } = options;
  const label = `[${index}/${total}]`;

  if (clip.materialType === 'unresolved' || !clip.sourcePath) {
    log.section(`${label}\n\nSkipping segment ${clip.segmentId || '(unknown id)'}`);
    log.error(
      `Could not resolve material_id "${clip.materialId}" to a source video/image. Skipping.`
    );
    return 'unresolved_material';
  }

  const filename = buildOutputFilename(index, clip.sourceFilename);
  const outputPath = path.join(outputDir, filename);

  log.section(`${label}\n\nExporting\n\n${filename}`);

  if (fileExistsSync(outputPath)) {
    log.warn(`Already exists, skipping: ${filename}`);
    return 'skipped';
  }

  if (!fileExistsSync(clip.sourcePath)) {
    log.error(`Source video not found: ${clip.sourcePath}`);
    return 'missing_source';
  }

  const startSeconds = microsToSeconds(clip.sourceStartUs);
  const durationSeconds = microsToSeconds(clip.sourceDurationUs);

  if (durationSeconds <= 0) {
    log.error(
      `Clip has zero or negative duration (${durationSeconds}s) for segment ${clip.segmentId}. Skipping.`
    );
    return 'ffmpeg_failed';
  }

  const args = buildFfmpegArgs({
    sourcePath: clip.sourcePath,
    startSeconds,
    durationSeconds,
    outputPath,
    reencode,
  });

  const result = runFfmpeg(ffmpegPath, args);

  if (!result.success) {
    log.error(`FFmpeg failed for ${filename} (exit code ${result.code}).`);
    if (result.stderr) {
      // Only show the tail of stderr so a bad clip doesn't flood the console.
      const tail = result.stderr.trim().split('\n').slice(-8).join('\n');
      log.error(`FFmpeg stderr (last lines):\n${tail}`);
    }
    return 'ffmpeg_failed';
  }

  log.success(`Exported ${filename}`);
  return 'exported';
}

module.exports = {
  buildOutputFilename,
  buildFfmpegArgs,
  runFfmpeg,
  exportClip,
};
