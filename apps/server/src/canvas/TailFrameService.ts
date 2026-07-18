import db from '../db/knex';
import { extractLastFrame } from '../utils/ffmpeg';
import { emitEvent } from '../utils/socket-emit';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface StoryboardRow {
  id: string;
  script_id: string;
  episode_number: number;
  scene_number: number;
  video_url: string | null;
  first_frame_url: string | null;
  last_frame_url: string | null;
}

// ---------------------------------------------------------------------------
// Tail Frame Service
// ---------------------------------------------------------------------------

/**
 * Link tail frames across consecutive storyboards in an episode.
 *
 * For every pair of consecutive storyboards (ordered by scene_number),
 * the last frame of the preceding storyboard is extracted from its video
 * and set as the `first_frame_url` of the next storyboard.
 *
 * Socket.IO events:
 *  - `tailframe:start`  { projectId, episodeNumber, totalLinks }
 *  - `tailframe:linked` { projectId, fromId, toId, frameUrl }
 *  - `tailframe:done`   { projectId, episodeNumber, linkedCount }
 *  - `tailframe:error`  { projectId, storyboardId, error }
 */
export async function linkTailFrames(
  projectId: string,
  episodeNumber: number,
): Promise<{ linkedCount: number }> {
  // Load storyboards for the episode, ordered by scene number.
  // We join through scripts to scope by project.
  const storyboards: StoryboardRow[] = await db('storyboards')
    .select('storyboards.*')
    .join('scripts', 'storyboards.script_id', 'scripts.id')
    .where('scripts.project_id', projectId)
    .andWhere('storyboards.episode_number', episodeNumber)
    .orderBy('storyboards.scene_number', 'asc');

  if (storyboards.length < 2) {
    return { linkedCount: 0 };
  }

  emitEvent('tailframe:start', {
    projectId,
    episodeNumber,
    totalLinks: storyboards.length - 1,
  });

  let linkedCount = 0;

  for (let i = 0; i < storyboards.length - 1; i++) {
    const current = storyboards[i];
    const next = storyboards[i + 1];

    // Skip if the current storyboard has no video
    if (!current.video_url) {
      emitEvent('tailframe:error', {
        projectId,
        storyboardId: current.id,
        error: 'No video URL available for tail frame extraction',
      });
      continue;
    }

    try {
      // Extract last frame from current storyboard's video
      const frameUrl = await extractLastFrame(current.video_url, projectId);

      // Update current storyboard's last_frame_url
      await db('storyboards')
        .where({ id: current.id })
        .update({ last_frame_url: frameUrl, update_time: Date.now() });

      // Set next storyboard's first_frame_url
      await db('storyboards')
        .where({ id: next.id })
        .update({ first_frame_url: frameUrl, update_time: Date.now() });

      linkedCount++;

      emitEvent('tailframe:linked', {
        projectId,
        fromId: current.id,
        toId: next.id,
        frameUrl,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      emitEvent('tailframe:error', {
        projectId,
        storyboardId: current.id,
        error: message,
      });
      // Continue with remaining pairs even if one fails
    }
  }

  emitEvent('tailframe:done', { projectId, episodeNumber, linkedCount });
  return { linkedCount };
}
