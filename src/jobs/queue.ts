import { Queue } from 'bullmq';
import { config } from '../config';
import { NormalizedOrderPayload } from '../couriers/CourierAdapter';

export interface OrderJobData {
  payload: NormalizedOrderPayload;
  batchId: string;
}

export const orderQueue = new Queue<OrderJobData>('orders', {
  connection: { url: config.redisUrl },
  defaultJobOptions: {
    attempts: config.retry.attempts,
    backoff: { type: 'exponential', delay: config.retry.delayMs },
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 500 },
  },
});
