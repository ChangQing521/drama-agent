import { describe, expect, it } from 'vitest';
import { buildSeedanceContent, type VideoReference } from '../videoService';

describe('Seedance content builder', () => {
  it('builds multimodal content with official roles', () => {
    const references: VideoReference[] = [
      { type: 'scene', assetId: 'image-1', url: 'https://example.com/a.png' },
      { type: 'video', assetId: 'video-1', url: 'https://example.com/a.mp4' },
      { type: 'audio', assetId: 'audio-1', url: 'https://example.com/a.mp3' },
    ];

    expect(buildSeedanceContent('prompt', references)).toEqual([
      { type: 'text', text: 'prompt' },
      {
        type: 'image_url',
        image_url: { url: 'https://example.com/a.png' },
        role: 'reference_image',
      },
      {
        type: 'video_url',
        video_url: { url: 'https://example.com/a.mp4' },
        role: 'reference_video',
      },
      {
        type: 'audio_url',
        audio_url: { url: 'https://example.com/a.mp3' },
        role: 'reference_audio',
      },
    ]);
  });

  it('rejects mixing frame mode with multimodal references', () => {
    expect(() => buildSeedanceContent('prompt', [
      {
        type: 'scene',
        assetId: 'first',
        url: 'https://example.com/first.png',
        role: 'first_frame',
      },
      { type: 'audio', assetId: 'audio', url: 'https://example.com/audio.mp3' },
    ])).toThrow('cannot be mixed');
  });

  it('rejects local reference videos', () => {
    expect(() => buildSeedanceContent('prompt', [
      { type: 'video', assetId: 'video', url: '/storage/uploads/a.mp4' },
    ])).toThrow('public URL');
  });

  it('rejects more than the supported reference count', () => {
    const references = Array.from({ length: 10 }, (_, index) => ({
      type: 'scene' as const,
      assetId: String(index),
      url: `https://example.com/${index}.png`,
    }));
    expect(() => buildSeedanceContent('prompt', references)).toThrow('at most 9 images');
  });
});
