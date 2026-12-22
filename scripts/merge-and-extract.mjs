import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const CLIPS = [
  { label: '01.mp4', file: path.resolve('public/video/01.mp4'), count: 28 },
  { label: '02.mp4', file: path.resolve('public/video/02.mp4'), count: 28 },
  { label: '03.mp4', file: path.resolve('public/video/03.mp4'), count: 28 },
  { label: '04.mp4', file: path.resolve('public/video/04.mp4'), count: 28 },
  { label: '05.mp4', file: path.resolve('public/video/05.mp4'), count: 28 },
  { label: '06.mp4', file: path.resolve('public/video/06.mp4'), count: 28 },
  { label: '07.mp4', file: path.resolve('public/video/07.mp4'), count: 28 },
  { label: '08.mp4', file: path.resolve('public/video/08.mp4'), count: 28 },
  { label: '09.mp4', file: path.resolve('public/video/09.mp4'), count: 28 },
];
const OUT_FRAMES_DIR = path.resolve('public/frames');

function probeDuration(filePath) {
  try {
    execFileSync(ffmpegPath, ['-i', filePath], { stdio: 'pipe' });
  } catch (err) {
    const stderr = err.stderr?.toString('utf8') || '';
    const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (m) {
      return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    }
  }
  return 10.0;
}

fs.mkdirSync(OUT_FRAMES_DIR, { recursive: true });
for (const f of fs.readdirSync(OUT_FRAMES_DIR)) {
  if (f.endsWith('.webp') || f.endsWith('.jpg') || f.endsWith('.png')) {
    fs.unlinkSync(path.join(OUT_FRAMES_DIR, f));
  }
}

let startNum = 1;
const counts = [];

for (const clip of CLIPS) {
  const dur = probeDuration(clip.file);
  const fps = (clip.count / dur).toFixed(4);
  console.log(
    `Extracting ${clip.count} lightweight reverse-scrub frames from ${clip.label} (${dur.toFixed(2)}s)...`
  );
  execFileSync(
    ffmpegPath,
    [
      '-y',
      '-i',
      clip.file,
      '-vf',
      `fps=${fps},scale=540:-2`,
      '-vframes',
      String(clip.count),
      '-start_number',
      String(startNum),
      '-q:v',
      '4',
      path.join(OUT_FRAMES_DIR, 'frame_%03d.jpg'),
    ],
    { stdio: 'pipe' }
  );
  const totalSoFar = fs
    .readdirSync(OUT_FRAMES_DIR)
    .filter((f) => f.endsWith('.jpg')).length;
  const actual = totalSoFar - (startNum - 1);
  counts.push(actual);
  startNum = totalSoFar + 1;
}

const files = fs
  .readdirSync(OUT_FRAMES_DIR)
  .filter((f) => f.endsWith('.jpg'))
  .sort();
const totalMB = (
  files.reduce((sum, f) => sum + fs.statSync(path.join(OUT_FRAMES_DIR, f)).size, 0) /
  (1024 * 1024)
).toFixed(2);

fs.writeFileSync(
  path.join(OUT_FRAMES_DIR, 'manifest.json'),
  JSON.stringify(
    {
      frameCount: files.length,
      v1FrameCount: counts[0],
      v2FrameCount: counts[1],
      v3FrameCount: counts[2],
      v4FrameCount: counts[3],
      ext: 'jpg',
    },
    null,
    2
  )
);

console.log(
  `Done! Total ${files.length} lightweight reverse frames (${counts.join('+')}, ${totalMB} MB total)`
);
