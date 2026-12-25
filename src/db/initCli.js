import { initDatabase } from './schema.js';
import { closePool } from './pool.js';
import { logger } from '../utils/logger.js';

async function main() {
  try {
    await initDatabase();
    logger.info('db:init completed successfully');
    await closePool();
    process.exit(0);
  } catch (err) {
    logger.error('db:init failed', { message: err.message });
    await closePool().catch(() => {});
    process.exit(1);
  }
}

main();
