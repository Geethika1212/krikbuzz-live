import { Router } from 'express';
import { checkDbHealth } from '../db/pool.js';
import { simulatorService } from '../services/simulatorService.js';
import { getAiStatus } from '../services/aiService.js';

const router = Router();

router.get('/', async (_req, res) => {
  const db = await checkDbHealth();
  const simulator = simulatorService.getStatus();
  const ai = getAiStatus();
  const healthy = db.ok;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    service: 'krikbuzz-live',
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database: db,
    simulator,
    ai: { configured: ai.configured, model: ai.model },
  });
});

export default router;
