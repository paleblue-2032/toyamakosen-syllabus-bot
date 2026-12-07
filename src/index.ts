import { startBot } from './bot.js';
import { errorMessage, logger } from './logger.js';

startBot().catch((error: unknown) => {
  logger.error(`起動に失敗しました: ${errorMessage(error)}`);
  process.exitCode = 1;
});
