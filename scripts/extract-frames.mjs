import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const INPUT_VIDEO = path.resolve('public/video/01.mp4');
const OUT_DIR = path.resolve('public/frames');
const TARGET_FRAMES = 120;

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const f of fs.readdirSync(OUT_DIR)) {
  if (f.endsWith('.webp') || f.endsWith('.jpg')) {
    fs.unlinkSync(path.join(OUT_DIR, f));
  }
}

// Probe duration from ffmpeg stderr output
let durationSec = 10.0;
try {
  execFileSync(ffmpegPath, ['-i', INPUT_VIDEO], { stdio: 'pipe' });
} catch (err) {
  const stderr = err.stderr?.toString('utf8') || '';
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (match) {
    durationSec =
      Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }
}

// Sample exact fps so output yields ~120 evenly-spaced frames across the full video
const sampleFps = (TARGET_FRAMES / durationSec).toFixed(4);
console.log(
  `Video duration: ${durationSec.toFixed(3)}s -> extracting ${TARGET_FRAMES} WebP frames at ${sampleFps} fps...`
);

execFileSync(
  ffmpegPath,
  [
    '-y',
    '-i',
    INPUT_VIDEO,
    '-vf',
    `fps=${sampleFps},scale=786:-2:flags=lanczos`,
    '-vframes',
    String(TARGET_FRAMES),
    '-c:v',
    'libwebp',
    '-quality',
    '78',
    '-compression_level',
    '4',
    path.join(OUT_DIR, 'frame_%03d.webp'),
  ],
  { stdio: 'inherit' }
);

const files = fs
  .readdirSync(OUT_DIR)
  .filter((f) => f.endsWith('.webp'))
  .sort();
const totalBytes = files.reduce(
  (sum, f) => sum + fs.statSync(path.join(OUT_DIR, f)).size,
  0
);

// Write manifest JSON so the frontend always knows the exact frame count & duration
fs.writeFileSync(
  path.join(OUT_DIR, 'manifest.json'),
  JSON.stringify(
    {
      frameCount: files.length,
      duration: Number(durationSec.toFixed(3)),
      ext: 'webp',
    },
    null,
    2
  )
);

console.log(
  `Extracted ${files.length} frames (${(totalBytes / (1024 * 1024)).toFixed(2)} MB total)`
);
