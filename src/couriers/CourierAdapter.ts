export interface NormalizedOrderPayload {
  externalOrderId: string;
  courierPartner: string;
  sender: {
    name: string;
    phone: string;
    address: string;
    city: string;
    pincode: string;
    state: string;
  };
  receiver: {
    name: string;
    phone: string;
    address: string;
    city: string;
    pincode: string;
    state: string;
  };
  package: {
    weight: number;      // kg
    length: number;      // cm
    width: number;       // cm
    height: number;      // cm
    value: number;       // INR
    description: string;
  };
  paymentMode: 'PREPAID' | 'COD';
  codAmount?: number;
  serviceType?: string;  // e.g. "SDD", "NDD" — courier-specific, defaults to SDD
}

export interface CourierOrderResult {
  courierOrderId: string;
  awbNumber: string;
  rawResponse: unknown;
}

export interface CourierTrackResult {
  status: string;
  rawResponse: unknown;
}

export interface CourierCancelResult {
  success: boolean;
  rawResponse: unknown;
}

export interface CourierAdapter {
  authenticate(): Promise<void>;
  createOrder(order: NormalizedOrderPayload): Promise<CourierOrderResult>;
  trackOrder(courierOrderId: string): Promise<CourierTrackResult>;
  cancelOrder(courierOrderId: string): Promise<CourierCancelResult>;
}
