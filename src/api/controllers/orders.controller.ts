import { randomUUID } from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { CreateOrderSchema, BulkOrderSchema } from '../../dto/order.dto';
import { OrderService } from '../../services/OrderService';
import { orderQueue } from '../../jobs/queue';

export const OrdersController = {
  async createOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const payload = CreateOrderSchema.parse(req.body);
      const requestId = req.headers['x-request-id'] as string;
      const order = await OrderService.createOrder(payload, requestId);
      res.status(201).json({ success: true, data: order });
    } catch (err) {
      next(err);
    }
  },

  async trackOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const order_id = req.params['order_id'] as string;
      const result = await OrderService.trackOrder(order_id);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  async cancelOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const order_id = req.params['order_id'] as string;
      const order = await OrderService.cancelOrder(order_id);
      res.json({ success: true, data: order });
    } catch (err) {
      next(err);
    }
  },

  async bulkCreateOrders(req: Request, res: Response, next: NextFunction) {
    try {
      const { orders } = BulkOrderSchema.parse(req.body);
      const batchId = randomUUID();

      await Promise.all(
        orders.map((payload) =>
          orderQueue.add(`order-${payload.externalOrderId}`, { payload, batchId }, {
            jobId: `order-${payload.externalOrderId}`, // dedup by externalOrderId
          })
        )
      );

      res.status(202).json({
        success: true,
        data: {
          batch_id: batchId,
          accepted: orders.length,
          message: 'Orders accepted for processing. Poll /batch/:batch_id for results.',
        },
      });
    } catch (err) {
      next(err);
    }
  },

  async getBatchStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const batch_id = req.params['batch_id'] as string;
      const result = await OrderService.getBatchStatus(batch_id);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
};
