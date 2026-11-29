#!/usr/bin/env node
'use strict';

/**
 * randomize-prefix.js
 *
 * Standalone, dependency-free script (fs + path only). Not wired into the
 * exporter on purpose, per request — this is a separate step you run on a
 * folder of already-exported clips.
 *
 * What it does:
 *   - Scans a folder for video files.
 *   - Generates a random 4-digit number (0000-9999) for each file, with no
 *     duplicates within that folder.
 *   - Renames each file to "NNNN_originalname.ext", keeping the original
 *     name intact after the prefix so you can still tell what a clip is
 *     even after the folder gets sorted alphabetically/by-name into random
 *     order.
 *
 * Usage:
 *   node randomize-prefix.js
 *       Uses the current working directory (i.e. run it from inside the
 *       folder that contains the videos, or double-click a .bat placed
 *       next to it in that folder).
 *
 *   node randomize-prefix.js "C:\path\to\folder\of\clips"
 *       Uses the given folder explicitly.
 *
 * Notes:
 *   - Only files with a recognized video extension are touched. Everything
 *     else in the folder (images, .txt notes, subfolders, etc.) is left
 *     alone.
 *   - There are only 10,000 possible 4-digit numbers (0000-9999), so this
 *     only works cleanly for folders with up to 10,000 video files. If a
 *     folder has more than that, the script will tell you and stop rather
 *     than silently reusing numbers.
 *   - Existing numeric prefixes (like the 0001_, 0002_... left over from
 *     the CapCut clip exporter) are NOT stripped — the random 4-digit
 *     number is simply added in front of whatever the filename already is.
 *     That's intentional: it's what breaks up the original timeline order
 *     when you sort by name, while the old prefix + original filename
 *     stays there for you to identify the clip.
 *   - Safe to re-run: running it again just adds another random prefix on
 *     top. If you want a fresh shuffle instead of stacking prefixes, sort
 *     that out by hand (or ask for a "strip old prefix first" variant).
 */

const fs = require('fs');
const path = require('path');

const VIDEO_EXTENSIONS = new Set([
  '.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v', '.flv', '.wmv', '.mpg', '.mpeg', '.ts',
]);

/**
 * Zero-pad a number to 4 digits.
 * @param {number} n
 * @returns {string}
 */
function pad4(n) {
  return String(n).padStart(4, '0');
}

/**
 * Generate `count` unique random integers in [0, 9999], returned as
 * zero-padded 4-digit strings, in random (shuffled) order.
 *
 * Implementation: build the full pool of 0000-9999, Fisher-Yates shuffle
 * it, then take the first `count`. This guarantees zero collisions without
 * any retry loops, and is O(10000) regardless of how many files you have.
 *
 * @param {number} count
 * @returns {string[]}
 */
function generateUniquePrefixes(count) {
  const pool = new Array(10000);
  for (let i = 0; i < 10000; i++) pool[i] = i;

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, count).map(pad4);
}

/**
 * List video files directly inside a folder (non-recursive).
 * @param {string} folder
 * @returns {string[]} filenames (not full paths)
 */
function listVideoFiles(folder) {
  const entries = fs.readdirSync(folder, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .filter((name) => VIDEO_EXTENSIONS.has(path.extname(name).toLowerCase()));
}

function main() {
  const folder = path.resolve(process.argv[2] || process.cwd());

  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    console.error(`[ERROR] Not a valid folder: ${folder}`);
    process.exitCode = 1;
    return;
  }

  const files = listVideoFiles(folder);

  if (files.length === 0) {
    console.log(`No video files found in: ${folder}`);
    return;
  }

  if (files.length > 10000) {
    console.error(
      `[ERROR] Found ${files.length} video files, but only 10,000 unique 4-digit prefixes exist (0000-9999).`
    );
    console.error(`Cannot guarantee collision-free prefixes. Aborting without renaming anything.`);
    process.exitCode = 1;
    return;
  }

  console.log(`Folder:      ${folder}`);
  console.log(`Video files: ${files.length}`);
  console.log(`Generating ${files.length} unique random 4-digit prefixes...\n`);

  const prefixes = generateUniquePrefixes(files.length);

  let renamed = 0;
  let skipped = 0;

  files.forEach((filename, i) => {
    const prefix = prefixes[i];
    const newName = `${prefix}_${filename}`;
    const oldPath = path.join(folder, filename);
    const newPath = path.join(folder, newName);

    if (fs.existsSync(newPath)) {
      // Astronomically unlikely given the shuffle-based generation, but
      // guard against it anyway rather than silently overwriting.
      console.error(`  [SKIP] Target already exists, not overwriting: ${newName}`);
      skipped += 1;
      return;
    }

    fs.renameSync(oldPath, newPath);
    console.log(`  ${filename}  ->  ${newName}`);
    renamed += 1;
  });

  console.log(`\nDone. Renamed ${renamed} file(s), skipped ${skipped}.`);
}

main();
