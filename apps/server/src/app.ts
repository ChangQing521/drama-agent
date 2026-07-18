import express from 'express';
import cors from 'cors';
import path from 'path';
import { errorHandler } from './middleware/errorHandler';
import projectRoutes from './routes/project';
import storyboardRoutes from './routes/storyboard';
import characterRoutes from './routes/character';
import sceneRoutes from './routes/scene';
import propRoutes from './routes/prop';
import providerRoutes from './routes/provider';
import generationRoutes from './routes/generation';
import pipelineRoutes from './routes/pipeline';
import agentRoutes from './routes/agent';
import scriptRoutes from './routes/script';
import memoryRoutes from './routes/memory';
import uploadRoutes from './routes/upload';
import promptRoutes from './routes/prompt';
import mediaAssetRoutes from './routes/mediaAsset';
import productionRunRoutes from './routes/productionRun';
import taskRoutes from './routes/task';
import assetLineageRoutes from './routes/assetLineage';
import agentProfileRoutes from './routes/agentProfile';
import { loadAppConfig, type AppConfig, isAllowedOrigin } from './config/AppConfig';
import { localOriginGuard } from './middleware/localOriginGuard';

export function createApp(config: AppConfig = loadAppConfig()): express.Express {
  const app = express();

  app.use(cors({
    origin: (origin, callback) => callback(null, isAllowedOrigin(origin, config)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  }));
  app.use(express.json({ limit: '10mb' }));
  app.use(localOriginGuard(config));

// 静态文件：项目资产
  app.use('/storage', express.static(path.join(process.cwd(), 'data', 'projects')));

// 健康检查
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', version: '1.0.0', uptime: process.uptime() });
  });

// 路由挂载
  app.use('/api/projects', projectRoutes);
  app.use('/api/storyboards', storyboardRoutes);
  app.use('/api/characters', characterRoutes);
  app.use('/api/scenes', sceneRoutes);
  app.use('/api/props', propRoutes);
  app.use('/api/providers', providerRoutes);
  app.use('/api/generate', generationRoutes);
  app.use('/api/pipeline', pipelineRoutes);
  app.use('/api/agent', agentRoutes);
  app.use('/api/scripts', scriptRoutes);
  app.use('/api/memory', memoryRoutes);
  app.use('/api/upload', uploadRoutes);
  app.use('/api/prompts', promptRoutes);
  app.use('/api/media-assets', mediaAssetRoutes);
  app.use('/api/production-runs', productionRunRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/assets', assetLineageRoutes);
  app.use('/api/agent-profiles', agentProfileRoutes);

// 生产模式：serve 前端静态文件（SPA fallback）
  if (config.server.serveFrontend) {
    const webDist = path.join(process.cwd(), 'apps', 'web', 'dist');
    app.use(express.static(webDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

// 错误处理
  app.use(errorHandler);
  return app;
}

export const app = createApp();
