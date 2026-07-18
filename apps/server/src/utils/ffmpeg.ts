import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs';
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

/**
 * Extract the last frame from a video file and save it as a PNG.
 *
 * @param videoUrl  Relative path or absolute URL to the video.
 *                  If it starts with '/storage/' it is resolved against the
 *                  monorepo's `data/projects/` directory.
 * @param projectId Used to place the output frame inside the project folder.
 * @returns The public URL path of the extracted frame (e.g. '/storage/<projectId>/frames/xxx.png').
 */
export function extractLastFrame(
  videoUrl: string,
  projectId: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    // Resolve the video path — support both local storage paths and remote URLs
    let videoPath: string;
    if (videoUrl.startsWith('/storage/')) {
      videoPath = path.join(PROJECT_ROOT, 'data', 'projects', videoUrl.replace('/storage/', ''));
    } else if (videoUrl.startsWith('http://') || videoUrl.startsWith('https://')) {
      videoPath = videoUrl;
    } else {
      videoPath = videoUrl;
    }

    // Ensure output directory exists
    const framesDir = path.join(PROJECT_ROOT, 'data', 'projects', projectId, 'frames');
    fs.mkdirSync(framesDir, { recursive: true });

    const frameId = `tail-${Date.now()}`;
    const outputPath = path.join(framesDir, `${frameId}.png`);
    const publicUrl = `/storage/${projectId}/frames/${frameId}.png`;

    ffmpeg(videoPath)
      .on('error', (err: Error) => {
        reject(new Error(`ffmpeg error extracting last frame: ${err.message}`));
      })
      .on('end', () => {
        if (fs.existsSync(outputPath)) {
          resolve(publicUrl);
        } else {
          reject(new Error('ffmpeg finished but output frame file was not created'));
        }
      })
      .screenshots({
        count: 1,
        folder: framesDir,
        filename: `${frameId}.png`,
        timemarks: ['99:59:59.999'], // Seek near the end; ffmpeg picks the last available frame
      });
  });
}
