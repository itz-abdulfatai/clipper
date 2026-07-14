# Reuse Guide — running this on a new project every time

The tool never needs code changes to work on a different project. Every
run just takes two arguments: **which draft to read** and **where to put
the output**. This doc is the repeatable workflow.

## The workflow, every time

### Step 1 — Cut in CapCut

Do your edit as normal. Cut everything you want as individual clips on the
timeline.

**Important:** if you use any compound clips, flatten them before
exporting. This tool only reads plain video-track segments; a nested
compound clip's inner cuts won't be visible to it until flattened.

### Step 2 — Find the project's `draft_content.json`

CapCut stores every project under a GUID folder here:

```
C:\Users\abdul\AppData\Local\CapCut\User Data\Projects\com.lveditor.draft\<GUID>\draft_content.json
```

The GUID folder names are meaningless, so don't hunt through them by hand.
Instead, run the included helper:

```
node list-projects.js
```

This prints every project CapCut knows about, most-recently-edited first,
with its real name, last-edited time, clip count, and the exact
`draft_content.json` path to copy:

```
Found 6 project(s) under:
C:\Users\abdul\AppData\Local\CapCut\User Data\Projects\com.lveditor.draft

Sorted by most recently edited first.

------------------------------------------------------------
Name:          couple viral cuts
Last edited:   2026-07-14 09:12:03
Video clips:   179
draft_content: C:\Users\abdul\AppData\Local\CapCut\User Data\Projects\com.lveditor.draft\A1B2C3D4-.../draft_content.json
------------------------------------------------------------
```

If your CapCut installation stores projects somewhere else (different
Windows username, custom install), pass that root explicitly:

```
node list-projects.js "D:\SomeOtherDrive\CapCut\User Data\Projects\com.lveditor.draft"
```

### Step 3 — Pick your output folder

Any folder works — it gets created automatically if it doesn't exist.
Use a different one per project so exports never collide, e.g.:

```
C:\Users\abdul\Videos\funny clips\viral\couple\cut
C:\Users\abdul\Videos\funny clips\viral\podcast\cut
C:\Users\abdul\Videos\exports\project-name\cut
```

### Step 4 — Run the exporter

```
node index.js "<draft_content.json path from step 2>" "<output folder from step 3>"
```

Example:

```
node index.js "C:\Users\abdul\AppData\Local\CapCut\User Data\Projects\com.lveditor.draft\A1B2C3D4-.../draft_content.json" "C:\Users\abdul\Videos\funny clips\viral\podcast\cut"
```

Or with `run.bat`:

```
run.bat "C:\Users\abdul\AppData\Local\CapCut\User Data\Projects\com.lveditor.draft\A1B2C3D4-.../draft_content.json" "C:\Users\abdul\Videos\funny clips\viral\podcast\cut"
```

That's it — no editing `index.js`, no touching config. Repeat steps 1–4
for every new project.

## Handling multiple source folders / moved videos

This tool never copies or moves your source videos — it reads whatever
absolute path is stored inside `draft_content.json` for each clip
(`materials.videos[].path`). As long as your original video files are
still at the location they were at when you imported them into CapCut,
it doesn't matter how many different folders they're spread across, or
how many different projects reference them. Each clip carries its own
correct source path independently.

If you get a lot of `Source video not found` errors, it means the
original files were moved/renamed/deleted since importing into CapCut —
this tool can't fix that; CapCut needs the same absolute paths to have
stayed valid.

## Running many projects back-to-back

There's nothing project-specific baked into the code, so you can just call
`node index.js` repeatedly, once per project, each with its own draft path
and output folder — including in a loop if you want to batch it. For
example, a simple batch file to export three projects one after another:

```bat
@echo off
node index.js "C:\...\ProjectA\draft_content.json" "C:\Users\abdul\Videos\exports\ProjectA"
node index.js "C:\...\ProjectB\draft_content.json" "C:\Users\abdul\Videos\exports\ProjectB"
node index.js "C:\...\ProjectC\draft_content.json" "C:\Users\abdul\Videos\exports\ProjectC"
pause
```

Save that next to `index.js` as e.g. `export-all.bat` and edit the paths
for whichever projects you're working through that day.

## Quick reference

| What changes between projects | What you do |
|---|---|
| Different project              | `node list-projects.js` → copy its `draft_content:` path |
| Different destination folder   | Pass any folder as the 2nd argument — created automatically |
| Different source video location| Nothing — each clip's source path is read from the project itself |
| Want frame-accurate cuts        | Edit `REENCODE` in `index.js` once, applies to all future runs |
| Files already exported          | Automatically skipped, safe to re-run any project any time |

## Files in this toolkit

| File               | Purpose                                                        |
|--------------------|-----------------------------------------------------------------|
| `index.js`         | CLI entry point — takes `<draft_content.json> <output folder>` |
| `parser.js`        | Reads the draft, resolves segments to source clips              |
| `exporter.js`      | Builds/runs FFmpeg commands per clip                             |
| `utils.js`         | Shared helpers                                                   |
| `list-projects.js` | Lists all CapCut projects with real names + paths (Step 2 helper)|
| `run.bat`          | Windows launcher, forwards arguments to `index.js`               |
| `README.md`        | Full technical documentation                                    |
| `REUSE_GUIDE.md`   | This file — the day-to-day workflow                              |
