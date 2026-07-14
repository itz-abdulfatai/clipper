# CapCut Clip Exporter

A dependency-free Node.js CLI that reads a **flattened** CapCut
`draft_content.json` and exports every timeline clip as an individual video
file using FFmpeg — no re-cutting required.

Built after inspecting an actual `draft_content.json` from a real project
(179 clips, one video track). Nothing about the JSON structure below is
guessed; it's what CapCut actually writes.

## How CapCut stores your cuts (what this tool relies on)

```
draft_content.json
├── tracks: [
│     { "type": "video", "segments": [
│         {
│           "id": "...",                       // segment id
│           "material_id": "...",              // -> materials.videos[i].id
│           "source_timerange": {"start": N, "duration": N},  // µs, in the ORIGINAL file
│           "target_timerange": {"start": N, "duration": N},  // µs, on the edited timeline
│           "speed": 1.0
│         }, ...
│     ]}
│   ]
└── materials:
      videos: [
        { "id": "...", "path": "C:/.../original_file.mp4", "material_name": "original_file.mp4", "duration": N }
      ]
      images: [ ... same shape, for photo materials dropped on a video track ]
```

- All `*_timerange` values are in **microseconds** (1,000,000 = 1 second).
- `source_timerange` is the trim range **inside the original source file**
  — exactly what's needed to re-cut with FFmpeg.
- `target_timerange` is only used to figure out timeline order.
- `segments[].material_id` resolves to `materials.videos[]` (or
  `materials.images[]`) by `id`, which holds the original absolute file
  `path` and `material_name` (original filename).
- Segments were already found in timeline order in the inspected project;
  the parser re-sorts by `target_timerange.start` anyway as a safety net.

If your project has more than one video track, all of their segments are
merged and globally sorted by timeline position, so exported numbering
still reflects true timeline order across the whole project.

## Requirements

- Node.js (v14+), no npm packages need to be installed — this project only
  uses Node's built-in `fs`, `path`, and `child_process` modules.
- FFmpeg installed at `C:\ffmpeg\bin\ffmpeg.exe` (or edit `FFMPEG_PATH` in
  `index.js` if yours lives elsewhere). PATH is never relied upon.

## Usage

From inside this folder, on Windows:

```
run.bat
```

or directly:

```
node index.js
```

This uses the defaults baked into `index.js`:

- Draft file: `draft_content.json` (place a copy in this folder, or edit
  `DEFAULT_DRAFT_PATH`)
- Output folder: `C:\Users\abdul\Videos\funny clips\viral\couple\cut`
- FFmpeg: `C:\ffmpeg\bin\ffmpeg.exe`

You can also pass explicit paths, without editing any code:

```
node index.js "D:\CapCut Drafts\MyProject\draft_content.json" "C:\Users\abdul\Videos\funny clips\viral\couple\cut"
run.bat "D:\CapCut Drafts\MyProject\draft_content.json" "C:\Users\abdul\Videos\funny clips\viral\couple\cut"
```

## Output

Files are named `NNNN_originalfilename.ext`, where `NNNN` is the clip's
1-based position in the timeline (zero-padded to 4 digits), e.g.:

```
0001_funny_cat.mp4
0002_funny_cat.mp4
0003_funny_cat.mp4
0004_podcast.mp4
0005_dog.mp4
```

The base filename always comes from the original source video, so the same
source file reused for multiple cuts produces multiple numbered outputs.

Progress is printed per clip:

```
[42/183]

Exporting

0042_podcast.mp4
  [OK] Exported 0042_podcast.mp4
```

At the end you get a summary:

```
Done.
  Exported:            176
  Skipped (existing):  0
  Missing source file: 2
  Unresolved material: 0
  FFmpeg failures:     1
  Total on timeline:   179
```

## Behavior details

- **Existing files are never overwritten.** If the target output filename
  already exists, that clip is skipped (logged as a warning) and the tool
  moves on.
- **Missing source videos never stop the run.** If the original file
  referenced by a clip can't be found on disk, an error is printed for that
  clip and the tool continues with the rest of the timeline.
- **Nothing throws and kills the whole batch.** FFmpeg failures for one
  clip (bad source, corrupt file, etc.) are logged and the run continues.

## Quality: lossless vs. re-encode

By default this tool does a **lossless stream copy** (`-c copy`) — fast, and
no quality loss. The catch: `-c copy` can only actually cut on a keyframe,
so a clip's start point may snap slightly earlier/later than your exact cut
in CapCut, depending on your source footage's keyframe interval (GOP size).

If you notice clips starting/ending slightly off:

1. Open `index.js`.
2. Find this near the top:
   ```js
   const REENCODE = false;
   ```
3. Change it to:
   ```js
   const REENCODE = true;
   ```

This switches every export to re-encoding with:

```
-c:v libx264 -crf 18 -preset fast
-c:a aac -b:a 192k
```

`crf 18` is visually near-lossless. This is slower than stream copy (real
encoding work happens per clip) but gives frame-accurate cuts regardless of
keyframe placement.

If you want to tweak the re-encode settings further (different CRF,
preset, or codec), edit the `reencode` branch inside `buildFfmpegArgs()` in
`exporter.js` — it's fully spelled out there, no abstraction to dig through.

## File overview

| File          | Purpose                                                              |
|---------------|-----------------------------------------------------------------------|
| `index.js`    | CLI entry point, configuration constants, orchestrates the export run |
| `parser.js`   | Reads `draft_content.json`, resolves segments to source clips         |
| `exporter.js` | Builds FFmpeg args, runs FFmpeg, handles skip/missing/failure logic   |
| `utils.js`    | Small shared helpers (time math, padding, filesystem checks, logging) |
| `run.bat`     | Windows double-click launcher                                         |

## Notes / limitations

- This tool only exports clips that sit on **video-type tracks** whose
  `material_id` resolves to `materials.videos[]` or `materials.images[]`.
  Text overlays, stickers, transitions, and audio-only tracks are
  intentionally not exported as "clips" — they aren't standalone source
  footage.
- `speed` on a segment is read but the export always uses the untouched
  `source_timerange` from the original file (so a clip that was sped up or
  slowed down in CapCut is exported at its **original** speed, not the
  edited speed). If you need the edited speed baked in too, that requires
  adding an FFmpeg `setpts`/`atempo` filter — ask and it can be added, it
  was left out here since the inspected project had no speed-changed clips
  and this is exporting *source material*, not a re-render of the edit.
