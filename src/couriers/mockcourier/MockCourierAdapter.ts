import { randomUUID } from 'crypto';
import {
  CourierAdapter,
  NormalizedOrderPayload,
  CourierOrderResult,
  CourierTrackResult,
  CourierCancelResult,
} from '../CourierAdapter';

export class MockCourierAdapter implements CourierAdapter {
  async authenticate(): Promise<void> {
    // No-op — mock needs no auth
  }

  async createOrder(order: NormalizedOrderPayload): Promise<CourierOrderResult> {
    const courierOrderId = `MOCK-${randomUUID().slice(0, 8).toUpperCase()}`;
    const awbNumber = `AWB-${randomUUID().slice(0, 10).toUpperCase()}`;
    return {
      courierOrderId,
      awbNumber,
      rawResponse: {
        mock: true,
        order_id: courierOrderId,
        awb: awbNumber,
        external_ref: order.externalOrderId,
      },
    };
  }

  async trackOrder(courierOrderId: string): Promise<CourierTrackResult> {
    return {
      status: 'IN_TRANSIT',
      rawResponse: {
        mock: true,
        order_id: courierOrderId,
        status: 'IN_TRANSIT',
        message: 'Shipment is on the way',
      },
    };
  }

  async cancelOrder(courierOrderId: string): Promise<CourierCancelResult> {
    return {
      success: true,
      rawResponse: {
        mock: true,
        order_id: courierOrderId,
        cancelled: true,
      },
    };
  }
}
