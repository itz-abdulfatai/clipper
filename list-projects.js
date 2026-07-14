#!/usr/bin/env node
'use strict';

/**
 * list-projects.js
 *
 * CapCut stores every project under a GUID-named folder, e.g.:
 *   C:\Users\<you>\AppData\Local\CapCut\User Data\Projects\com.lveditor.draft\<GUID>\draft_content.json
 *
 * The GUID tells you nothing. This script scans that root folder, opens
 * each project's draft_content.json just far enough to read its `name`
 * and `update_time`, and prints a sorted, human-readable list so you can
 * find the project you just edited and grab its real path in one look.
 *
 * Usage:
 *   node list-projects.js
 *   node list-projects.js "C:\Users\abdul\AppData\Local\CapCut\User Data\Projects\com.lveditor.draft"
 *
 * If no path is given, the default Windows CapCut projects root is used.
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_PROJECTS_ROOT =
  'C:\\Users\\abdul\\AppData\\Local\\CapCut\\User Data\\Projects\\com.lveditor.draft';

function formatTimestamp(unixSeconds) {
  if (!unixSeconds || typeof unixSeconds !== 'number') return '(unknown)';
  // CapCut's update_time is a plain unix timestamp in seconds.
  const d = new Date(unixSeconds * 1000);
  if (Number.isNaN(d.getTime())) return '(unknown)';
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function main() {
  const root = process.argv[2] || DEFAULT_PROJECTS_ROOT;

  if (!fs.existsSync(root)) {
    console.error(`[ERROR] Projects folder not found: ${root}`);
    console.error(`Pass the correct path as an argument, e.g.:`);
    console.error(`  node list-projects.js "C:\\Users\\<you>\\AppData\\Local\\CapCut\\User Data\\Projects\\com.lveditor.draft"`);
    process.exitCode = 1;
    return;
  }

  const entries = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory());

  const projects = [];

  for (const entry of entries) {
    const projectDir = path.join(root, entry.name);
    const draftPath = path.join(projectDir, 'draft_content.json');

    if (!fs.existsSync(draftPath)) continue;

    let name = '(unnamed)';
    let updateTime = 0;
    try {
      const raw = fs.readFileSync(draftPath, 'utf8');
      const data = JSON.parse(raw);
      name = data.name || name;
      updateTime = data.update_time || 0;
    } catch (err) {
      name = `(unreadable: ${err.message})`;
    }

    let segmentCount = 0;
    try {
      const raw = fs.readFileSync(draftPath, 'utf8');
      const data = JSON.parse(raw);
      const tracks = Array.isArray(data.tracks) ? data.tracks : [];
      segmentCount = tracks
        .filter((t) => t && t.type === 'video')
        .reduce((sum, t) => sum + (Array.isArray(t.segments) ? t.segments.length : 0), 0);
    } catch (err) {
      // ignore, segmentCount stays 0
    }

    projects.push({
      name,
      updateTime,
      segmentCount,
      draftPath,
      folder: entry.name,
    });
  }

  projects.sort((a, b) => b.updateTime - a.updateTime);

  if (projects.length === 0) {
    console.log(`No CapCut projects with a draft_content.json were found under:\n${root}`);
    return;
  }

  console.log(`Found ${projects.length} project(s) under:\n${root}\n`);
  console.log(`Sorted by most recently edited first.\n`);

  for (const p of projects) {
    console.log('----------------------------------------------------------');
    console.log(`Name:          ${p.name}`);
    console.log(`Last edited:   ${formatTimestamp(p.updateTime)}`);
    console.log(`Video clips:   ${p.segmentCount}`);
    console.log(`draft_content: ${p.draftPath}`);
  }
  console.log('----------------------------------------------------------');
  console.log(`\nCopy the "draft_content:" path of the project you want and pass it to index.js, e.g.:`);
  console.log(`  node index.js "<draft_content path>" "<output folder>"`);
}

main();
