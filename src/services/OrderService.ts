import { prisma } from '../db/client';

const OrderStatus = {
  CREATED: 'CREATED' as const,
  PICKED_UP: 'PICKED_UP' as const,
  IN_TRANSIT: 'IN_TRANSIT' as const,
  DELIVERED: 'DELIVERED' as const,
  CANCELLED: 'CANCELLED' as const,
  FAILED: 'FAILED' as const,
};
type OrderStatusType = typeof OrderStatus[keyof typeof OrderStatus];
import { CourierRegistry } from '../couriers/CourierRegistry';
import { NormalizedOrderPayload } from '../couriers/CourierAdapter';
import { AppError } from '../errors/AppError';
import { ERROR_CODES } from '../errors/errorTypes';
import { logger } from '../utils/logger';

export const OrderService = {
  async createOrder(payload: NormalizedOrderPayload, requestId?: string) {
    // Idempotency check
    const existing = await prisma.order.findUnique({
      where: { externalOrderId: payload.externalOrderId },
    });
    if (existing && existing.status !== OrderStatus.FAILED) {
      throw new AppError(
        ERROR_CODES.DUPLICATE_ORDER,
        `Order ${payload.externalOrderId} already exists`,
        409
      );
    }

    const adapter = CourierRegistry.getAdapter(payload.courierPartner);

    // Persist initial record (upsert allows retry of previously-failed orders)
    const order = await prisma.order.upsert({
      where: { externalOrderId: payload.externalOrderId },
      create: {
        externalOrderId: payload.externalOrderId,
        courierPartner: payload.courierPartner,
        status: OrderStatus.CREATED,
        requestPayload: payload as unknown as object,
      },
      update: {
        status: OrderStatus.CREATED,
        errorMessage: null,
        requestPayload: payload as unknown as object,
      },
    });

    try {
      const result = await adapter.createOrder(payload);

      const updated = await prisma.order.update({
        where: { id: order.id },
        data: {
          courierOrderId: result.courierOrderId,
          awbNumber: result.awbNumber,
          responsePayload: result.rawResponse as object,
          status: OrderStatus.CREATED,
        },
      });

      logger.info(
        { order_id: order.id, courier_partner: payload.courierPartner },
        'Order created successfully'
      );

      return updated;
    } catch (err) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.FAILED,
          errorMessage: err instanceof Error ? err.message : 'Unknown error',
        },
      });
      logger.error(
        { order_id: order.id, courier_partner: payload.courierPartner, request_id: requestId, err },
        'Order creation failed'
      );
      throw err;
    }
  },

  async trackOrder(orderId: string) {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new AppError(ERROR_CODES.ORDER_NOT_FOUND, `Order ${orderId} not found`, 404);
    }
    if (!order.awbNumber && !order.courierOrderId) {
      throw new AppError(
        ERROR_CODES.COURIER_REQUEST_ERROR,
        'Order has no AWB yet — it may still be processing',
        400
      );
    }

    const adapter = CourierRegistry.getAdapter(order.courierPartner);
    // Use AWB for tracking (UrbaneBolt tracks by AWB); fall back to courierOrderId for other couriers
    const trackIdentifier = (order.awbNumber ?? order.courierOrderId) as string;
    const trackResult = await adapter.trackOrder(trackIdentifier);
    const mappedStatus = mapToOrderStatus(trackResult.status);

    const [updatedOrder] = await prisma.$transaction([
      prisma.order.update({
        where: { id: orderId },
        data: { status: mappedStatus },
      }),
      prisma.trackingHistory.create({
        data: {
          orderId,
          status: trackResult.status,
          rawPayload: trackResult.rawResponse as object,
        },
      }),
    ]);

    const history = await prisma.trackingHistory.findMany({
      where: { orderId },
      orderBy: { recordedAt: 'asc' },
    });

    return { order: updatedOrder, history };
  },

  async cancelOrder(orderId: string) {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new AppError(ERROR_CODES.ORDER_NOT_FOUND, `Order ${orderId} not found`, 404);
    }
    if (!order.awbNumber && !order.courierOrderId) {
      throw new AppError(
        ERROR_CODES.COURIER_REQUEST_ERROR,
        'Order has no AWB yet — cannot cancel',
        400
      );
    }

    const adapter = CourierRegistry.getAdapter(order.courierPartner);
    // Use AWB for cancellation (UrbaneBolt cancels by AWB)
    const cancelIdentifier = (order.awbNumber ?? order.courierOrderId) as string;
    await adapter.cancelOrder(cancelIdentifier);

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.CANCELLED },
    });

    logger.info({ order_id: orderId }, 'Order cancelled');
    return updated;
  },

  async createOrderWithBatch(payload: NormalizedOrderPayload, batchId: string, requestId?: string) {
    const existing = await prisma.order.findUnique({
      where: { externalOrderId: payload.externalOrderId },
    });
    if (existing && existing.status !== OrderStatus.FAILED) {
      // Already created (idempotent) — skip silently
      return existing;
    }

    const adapter = CourierRegistry.getAdapter(payload.courierPartner);

    const order = await prisma.order.upsert({
      where: { externalOrderId: payload.externalOrderId },
      create: {
        externalOrderId: payload.externalOrderId,
        courierPartner: payload.courierPartner,
        status: OrderStatus.CREATED,
        requestPayload: payload as unknown as object,
        batchId,
      },
      update: {
        status: OrderStatus.CREATED,
        errorMessage: null,
        requestPayload: payload as unknown as object,
        batchId,
      },
    });

    try {
      const result = await adapter.createOrder(payload);
      const updated = await prisma.order.update({
        where: { id: order.id },
        data: {
          courierOrderId: result.courierOrderId,
          awbNumber: result.awbNumber,
          responsePayload: result.rawResponse as object,
          status: OrderStatus.CREATED,
        },
      });
      logger.info({ order_id: order.id, batch_id: batchId }, 'Batch order created');
      return updated;
    } catch (err) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.FAILED,
          errorMessage: err instanceof Error ? err.message : 'Unknown error',
        },
      });
      logger.error({ order_id: order.id, courier_partner: payload.courierPartner, batch_id: batchId, request_id: requestId, err }, 'Batch order failed');
      throw err;
    }
  },

  async getBatchStatus(batchId: string) {
    const orders = await prisma.order.findMany({ where: { batchId } });
    if (orders.length === 0) {
      throw new AppError(ERROR_CODES.ORDER_NOT_FOUND, `Batch ${batchId} not found`, 404);
    }

    const total = orders.length;
    type OrderRow = { courierOrderId: string | null; status: string; externalOrderId: string; id: string; awbNumber: string | null; errorMessage: string | null };
    const succeeded = (orders as OrderRow[]).filter(
      (o) => o.courierOrderId !== null && o.status !== OrderStatus.FAILED
    ).length;
    const failed = (orders as OrderRow[]).filter((o) => o.status === OrderStatus.FAILED).length;
    const pending = total - succeeded - failed;

    const batchStatus =
      pending === 0 ? 'completed' : succeeded > 0 ? 'processing' : 'pending';

    return {
      batchId,
      status: batchStatus,
      total,
      succeeded,
      failed,
      results: (orders as OrderRow[]).map((o) => ({
        order_id: o.externalOrderId,
        internal_id: o.id,
        status: o.status,
        awb: o.awbNumber,
        reason: o.errorMessage,
      })),
    };
  },
};

function mapToOrderStatus(courierStatus: string): OrderStatusType {
  const map: Record<string, OrderStatusType> = {
    CREATED: OrderStatus.CREATED,
    PICKED_UP: OrderStatus.PICKED_UP,
    IN_TRANSIT: OrderStatus.IN_TRANSIT,
    DELIVERED: OrderStatus.DELIVERED,
    CANCELLED: OrderStatus.CANCELLED,
    FAILED: OrderStatus.FAILED,
  };
  return map[courierStatus.toUpperCase()] ?? OrderStatus.IN_TRANSIT;
}
