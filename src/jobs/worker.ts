import { Worker } from 'bullmq';
import { config } from '../config';
import { OrderService } from '../services/OrderService';
import { OrderJobData } from './queue';
import { logger } from '../utils/logger';

export function startWorker(): Worker {
  const worker = new Worker<OrderJobData>(
    'orders',
    async (job) => {
      const { payload, batchId } = job.data;
      logger.info(
        { job_id: job.id, order_id: payload.externalOrderId, batch_id: batchId },
        'Processing bulk order job'
      );

      // Set batchId on the payload so OrderService can store it
      await OrderService.createOrderWithBatch(payload, batchId);
    },
    {
      connection: { url: config.redisUrl },
      concurrency: config.bulk.concurrency,
    }
  );

  worker.on('completed', (job) => {
    logger.info({ job_id: job.id }, 'Bulk order job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error({ job_id: job?.id, err }, 'Bulk order job failed');
  });

  return worker;
}
