import { randomUUID } from 'crypto';
import express from 'express';
import { config } from './config';
import { logger } from './utils/logger';
import { CourierRegistry } from './couriers/CourierRegistry';
import { UrbaneBoltAdapter } from './couriers/urbanebolt/UrbaneBoltAdapter';
import { MockCourierAdapter } from './couriers/mockcourier/MockCourierAdapter';
import ordersRouter from './api/routes/orders.routes';
import { errorHandler } from './errors/errorHandler';
import { startWorker } from './jobs/worker';

const app = express();
app.use(express.json());

// Attach request ID to every request
app.use((req, _res, next) => {
  req.headers['x-request-id'] = req.headers['x-request-id'] ?? randomUUID();
  next();
});

// Register courier adapters
CourierRegistry.register(
  'urbanebolt',
  new UrbaneBoltAdapter({
    baseUrl: config.urbanebolt.baseUrl,
    username: config.urbanebolt.username,
    password: config.urbanebolt.password,
    customerCode: config.urbanebolt.customerCode,
    retryAttempts: config.retry.attempts,
    retryDelayMs: config.retry.delayMs,
  })
);
CourierRegistry.register('mockcourier', new MockCourierAdapter());

async function bootstrap() {
  // Attempt UrbaneBolt auth at startup — non-fatal if it fails
  try {
    const ubAdapter = CourierRegistry.getAdapter('urbanebolt') as UrbaneBoltAdapter;
    await ubAdapter.authenticate();
    logger.info('UrbaneBolt authenticated at startup');
  } catch (err) {
    logger.warn({ err }, 'UrbaneBolt initial auth failed — will retry on first request');
  }

  // Mount routes
  app.use('/api/v1/orders', ordersRouter);

  // Global error handler — must be registered after routes
  app.use(errorHandler);

  // Start BullMQ worker
  startWorker();
  logger.info('BullMQ worker started');

  app.listen(config.port, () => {
    logger.info(`Server running on port ${config.port}`);
  });
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Bootstrap failed');
  process.exit(1);
});
