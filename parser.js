'use strict';

/**
 * parser.js
 *
 * Reads a (flattened, no nested compound clips) CapCut `draft_content.json`
 * and turns it into a flat, timeline-ordered list of "clip" descriptors that
 * exporter.js can turn into FFmpeg calls.
 *
 * ----------------------------------------------------------------------
 * ACTUAL JSON STRUCTURE DETECTED (inspected directly, nothing assumed)
 * ----------------------------------------------------------------------
 * Top level draft_content.json relevant keys:
 *
 *   {
 *     "tracks": [
 *       {
 *         "type": "video",
 *         "id": "083FBE73-...",
 *         "segments": [
 *           {
 *             "id": "084B35C9-...",                 // segment id
 *             "material_id": "ABAA6BC6-...",         // -> materials.videos[i].id
 *             "source_timerange": { "start": 0, "duration": 13300000 },
 *             "target_timerange": { "start": 0, "duration": 13300000 },
 *             "speed": 1.0,
 *             ...
 *           },
 *           ...
 *         ]
 *       }
 *     ],
 *     "materials": {
 *       "videos": [
 *         {
 *           "id": "ABAA6BC6-...",
 *           "type": "video",
 *           "path": "C:/Users/abdul/Videos/funny clips/viral/couple/coreybrooks_....mp4",
 *           "material_name": "coreybrooks_....mp4",
 *           "duration": 13300000,
 *           "width": 720,
 *           "height": 1280,
 *           ...
 *         },
 *         ...
 *       ],
 *       "images": [ ... ],   // same shape, used for photo materials
 *       ... (many other material arrays we don't care about: texts, effects,
 *            transitions, audios, etc.)
 *     }
 *   }
 *
 * Key findings from inspecting the uploaded project (179 segments):
 *   - source_timerange.start / .duration are in MICROSECONDS.
 *   - target_timerange.start / .duration are also microseconds, and this is
 *     the position on the OUTPUT timeline (used only for ordering here).
 *   - segments in tracks[i].segments are already stored in timeline order
 *     (verified: target_timerange.start is non-decreasing across the array).
 *     We still defensively sort by target_timerange.start in case a future
 *     project export doesn't guarantee this.
 *   - segment.material_id resolves 1:1 to an entry in materials.videos[].id
 *     (in this project every segment resolved to a video material; the
 *     parser also checks materials.images[] defensively in case a segment
 *     references a still-image material dropped onto the video track).
 *   - segment.speed was 1.0 for every segment in this project. If a clip was
 *     sped up/slowed down, source duration and target duration differ
 *     (target_duration = source_duration / speed). We use source_timerange
 *     directly for trimming from the ORIGINAL file, which is correct
 *     regardless of speed, since we're not trying to reproduce the speed
 *     ramp -- we're extracting the untouched underlying footage that was
 *     used for the cut. (If you also want speed changes baked into the
 *     export, see the note above the ffmpeg args in exporter.js.)
 *   - There was only one video track in this project. The parser still
 *     supports multiple "video" type tracks and merges + globally sorts
 *     their segments by target_timerange.start, so it keeps working if a
 *     project has more than one video track.
 */

const fs = require('fs');
const { basenameCrossPlatform } = require('./utils');

/**
 * Load and JSON.parse draft_content.json from disk.
 * @param {string} draftPath Absolute or relative path to draft_content.json
 * @returns {object} parsed draft
 */
function loadDraft(draftPath) {
  if (!fs.existsSync(draftPath)) {
    throw new Error(`draft_content.json not found at: ${draftPath}`);
  }
  const raw = fs.readFileSync(draftPath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Failed to parse draft_content.json as JSON: ${err.message}`
    );
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('draft_content.json did not contain a JSON object.');
  }
  return parsed;
}

/**
 * Build a lookup map of material id -> { type, path, filename, duration }
 * covering the material arrays that can actually appear on a video track
 * (videos and images). Other material arrays (texts, effects, transitions,
 * audio, stickers, etc.) are ignored -- they are not "clips" with a source
 * video file to export.
 *
 * @param {object} materials draft.materials
 * @returns {Map<string, {type: string, path: string, filename: string, duration: number}>}
 */
function buildMaterialIndex(materials) {
  const index = new Map();
  if (!materials) return index;

  const collections = [
    { key: 'videos', type: 'video' },
    { key: 'images', type: 'image' },
  ];

  for (const { key, type } of collections) {
    const list = Array.isArray(materials[key]) ? materials[key] : [];
    for (const mat of list) {
      if (!mat || !mat.id) continue;
      const sourcePath = mat.path || mat.media_path || '';
      index.set(mat.id, {
        type,
        path: sourcePath,
        filename: mat.material_name || basenameCrossPlatform(sourcePath),
        duration: typeof mat.duration === 'number' ? mat.duration : 0,
      });
    }
  }

  return index;
}

/**
 * Walk every "video" type track's segments, resolve each to its source
 * material, and return a single, globally timeline-ordered array of clip
 * descriptors.
 *
 * @param {object} draft Parsed draft_content.json
 * @returns {Array<object>} clips, each shaped as:
 *   {
 *     segmentId, materialId,
 *     sourceStartUs, sourceDurationUs,
 *     targetStartUs, targetDurationUs,
 *     speed,
 *     materialType,       // 'video' | 'image' | 'unresolved'
 *     sourcePath,         // absolute path recorded in the project
 *     sourceFilename,     // original filename to reuse for the export
 *   }
 */
function parseTimeline(draft) {
  const tracks = Array.isArray(draft.tracks) ? draft.tracks : [];
  const materialIndex = buildMaterialIndex(draft.materials);

  const videoTracks = tracks.filter((t) => t && t.type === 'video');

  /** @type {Array<object>} */
  const collected = [];

  for (const track of videoTracks) {
    const segments = Array.isArray(track.segments) ? track.segments : [];
    for (const seg of segments) {
      if (!seg) continue;

      const materialId = seg.material_id || '';
      const material = materialIndex.get(materialId);

      const sourceTimerange = seg.source_timerange || {};
      const targetTimerange = seg.target_timerange || {};

      collected.push({
        segmentId: seg.id || '',
        materialId,
        sourceStartUs:
          typeof sourceTimerange.start === 'number'
            ? sourceTimerange.start
            : 0,
        sourceDurationUs:
          typeof sourceTimerange.duration === 'number'
            ? sourceTimerange.duration
            : 0,
        targetStartUs:
          typeof targetTimerange.start === 'number'
            ? targetTimerange.start
            : 0,
        targetDurationUs:
          typeof targetTimerange.duration === 'number'
            ? targetTimerange.duration
            : 0,
        speed: typeof seg.speed === 'number' ? seg.speed : 1.0,
        materialType: material ? material.type : 'unresolved',
        sourcePath: material ? material.path : '',
        sourceFilename: material ? material.filename : '',
      });
    }
  }

  // Defensive global sort by timeline position, in case segments were not
  // already ordered (e.g. multiple video tracks, or a future export that
  // doesn't preserve array order).
  collected.sort((a, b) => a.targetStartUs - b.targetStartUs);

  return collected;
}

module.exports = {
  loadDraft,
  buildMaterialIndex,
  parseTimeline,
};
