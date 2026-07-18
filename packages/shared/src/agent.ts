export type AgentType = 'script' | 'director' | 'storyboard' | 'asset';
export type AgentMessageRole = 'user' | 'assistant' | 'system' | 'agent';

export interface AgentMessage {
  id: string;
  role: AgentMessageRole;
  content: string;
  agentType?: AgentType;
  timestamp: number;
}

export type TaskStatus = 'pending' | 'running' | 'done' | 'error';

export interface GenerationTask {
  id: string;
  projectId: string;
  storyboardId: string;
  type: 'image' | 'video' | 'audio';
  provider: string;
  status: TaskStatus;
  externalTaskId: string | null;
  resultUrl: string | null;
  retryCount: number;
  errorMessage: string | null;
  createTime: number;
  updateTime: number;
}
