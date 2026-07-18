import http from 'http';
import { createApp } from './app';
import { loadAppConfig, type AppConfig } from './config/AppConfig';
import db from './db/knex';
import { createSocketServer } from './socket';
import { setIO } from './socket/io';
import { startPeriodicSave, stopPeriodicSave, saveAllVectorStores } from './memory';
import { resumeVideoTasks } from './ai/videoService';
import { resumeImageTasks } from './ai/imageService';
import { resumePipelines } from './canvas/PipelineRunner';
import { recoverProductionRuns } from './production/ProductionRunService';
import { productionRunExecutor } from './production/ProductionRunExecutor';

async function start() {
  const config = loadAppConfig();
  await db.migrate.latest();
  await ensureConfiguredProvider(config);

  const httpServer = http.createServer(createApp(config));
  const io = createSocketServer(httpServer, config);

  setIO(io);
  await resumeVideoTasks();
  await resumeImageTasks();
  await resumePipelines();
  for (const runId of await recoverProductionRuns()) productionRunExecutor.start(runId);

  // Start periodic vector index auto-save
  startPeriodicSave();

  httpServer.listen(config.server.port, config.server.host, () => {
    console.log(`[DramaEngine] Server running on http://${config.server.host}:${config.server.port}`);
  });
}

async function ensureConfiguredProvider(config: AppConfig): Promise<void> {
  const findcg = config.providers?.findcg;
  if (!findcg) return;

  const existing = await db('ai_providers').where({ name: 'findcg-gpt-image-2' }).first();
  const providerConfig = JSON.stringify({
    baseUrl: findcg.baseUrl || 'https://www.findcg.com/v1',
    model: findcg.model || 'gpt-image-2',
  });

  if (existing) {
    await db('ai_providers').where({ id: existing.id }).update({ api_key: findcg.apiKey, config: providerConfig });
    return;
  }

  await db('ai_providers').insert({
    id: 'findcg-gpt-image-2',
    name: 'findcg-gpt-image-2',
    category: 'image',
    config: providerConfig,
    api_key: findcg.apiKey,
    is_default: 1,
    create_time: Date.now(),
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

// Graceful shutdown: save all vector indices and stop periodic timer
function shutdown() {
  console.log('[DramaEngine] Shutting down...');
  stopPeriodicSave();
  try {
    saveAllVectorStores();
    console.log('[DramaEngine] Vector indices saved');
  } catch (err) {
    console.error('[DramaEngine] Failed to save vector indices on shutdown:', err);
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
