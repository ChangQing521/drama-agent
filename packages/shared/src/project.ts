export interface Project {
  id: string;
  name: string;
  description: string | null;
  coverImage: string | null;
  aspectRatio: '16:9' | '9:16' | '1:1';
  metadata: Record<string, unknown>;
  createTime: number;
  updateTime: number;
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  aspectRatio?: '16:9' | '9:16' | '1:1';
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
  coverImage?: string;
  aspectRatio?: '16:9' | '9:16' | '1:1';
  metadata?: Record<string, unknown>;
}
