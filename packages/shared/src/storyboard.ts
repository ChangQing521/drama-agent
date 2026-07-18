export type ShotType = 'close-up' | 'medium' | 'wide' | 'extreme-close' | 'over-shoulder';
export type CameraAngle = 'eye-level' | 'high' | 'low' | 'dutch' | 'bird-eye';
export type CameraMovement = 'static' | 'pan' | 'tilt' | 'dolly' | 'tracking' | 'zoom';
export type StoryboardStatus = 'pending' | 'generating' | 'done' | 'error';

export interface Storyboard {
  id: string;
  scriptId: string;
  episodeNumber: number;
  sceneNumber: number;
  shotType: ShotType | null;
  cameraAngle: CameraAngle | null;
  cameraMovement: CameraMovement | null;
  dialogue: string | null;
  narration: string | null;
  action: string | null;
  emotion: string | null;
  duration: number | null;
  imagePrompt: string | null;
  videoPrompt: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
  firstFrameUrl: string | null;
  lastFrameUrl: string | null;
  characterIds: string[];
  sceneId: string | null;
  propIds: string[];
  status: StoryboardStatus;
  canvasPosition: { x: number; y: number } | null;
  metadata: Record<string, unknown>;
  createTime: number;
  updateTime: number;
}

export interface CreateStoryboardInput {
  scriptId: string;
  episodeNumber: number;
  sceneNumber: number;
  shotType?: ShotType;
  cameraAngle?: CameraAngle;
  cameraMovement?: CameraMovement;
  dialogue?: string;
  narration?: string;
  action?: string;
  emotion?: string;
  duration?: number;
  imagePrompt?: string;
  videoPrompt?: string;
  characterIds?: string[];
  sceneId?: string;
  propIds?: string[];
  canvasPosition?: { x: number; y: number };
}

export interface UpdateStoryboardInput {
  shotType?: ShotType;
  cameraAngle?: CameraAngle;
  cameraMovement?: CameraMovement;
  dialogue?: string;
  narration?: string;
  action?: string;
  emotion?: string;
  duration?: number;
  imagePrompt?: string;
  videoPrompt?: string;
  imageUrl?: string;
  videoUrl?: string;
  firstFrameUrl?: string;
  lastFrameUrl?: string;
  characterIds?: string[];
  sceneId?: string;
  propIds?: string[];
  status?: StoryboardStatus;
  canvasPosition?: { x: number; y: number };
  metadata?: Record<string, unknown>;
}
