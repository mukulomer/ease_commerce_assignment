import axios, { AxiosInstance } from 'axios';
import {
  CourierAdapter,
  NormalizedOrderPayload,
  CourierOrderResult,
  CourierTrackResult,
  CourierCancelResult,
} from '../CourierAdapter';
import {
  UBAuthResponse,
  UBManifestRequest,
  UBManifestResponseItem,
  UBTrackResponse,
  UBCancelResponse,
} from './urbanebolt.types';
import { retryWithBackoff } from '../../utils/retry';
import { AppError } from '../../errors/AppError';
import { ERROR_CODES } from '../../errors/errorTypes';
import { logger } from '../../utils/logger';

interface UBConfig {
  baseUrl: string;
  username: string;
  password: string;
  customerCode: string;
  retryAttempts: number;
  retryDelayMs: number;
}

export class UrbaneBoltAdapter implements CourierAdapter {
  private client: AxiosInstance;
  private token: string | null = null;

  constructor(private cfg: UBConfig) {
    this.client = axios.create({ baseURL: cfg.baseUrl, timeout: 15000 });

    this.client.interceptors.request.use((config) => {
      if (this.token) {
        config.headers['Authorization'] = `Bearer ${this.token}`;
      }
      return config;
    });
  }

  async authenticate(): Promise<void> {
    const response = await this.client.post<UBAuthResponse>('/api/v1/auth/getToken/', {
      username: this.cfg.username,
      password: this.cfg.password,
    });
    this.token = response.data.token;
    logger.info('UrbaneBolt authenticated successfully');
  }

  private async callWithAuthRetry<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 401) {
        logger.warn('UrbaneBolt token expired — re-authenticating');
        await this.authenticate();
        try {
          return await fn();
        } catch {
          throw new AppError(
            ERROR_CODES.COURIER_AUTH_FAILED,
            'UrbaneBolt authentication failed after retry',
            502
          );
        }
      }
      throw err;
    }
  }

  private mapCourierError(err: unknown, context: string): never {
    if (axios.isAxiosError(err)) {
      if (err.response) {
        const status = err.response.status;
        if (status >= 400 && status < 500) {
          throw new AppError(
            ERROR_CODES.COURIER_REQUEST_ERROR,
            `UrbaneBolt rejected the request during ${context}`,
            400
          );
        }
        throw new AppError(
          ERROR_CODES.COURIER_UNAVAILABLE,
          `UrbaneBolt is unavailable during ${context}`,
          502
        );
      }
      throw new AppError(
        ERROR_CODES.COURIER_UNAVAILABLE,
        `Network error during ${context}`,
        502
      );
    }
    throw err;
  }

  async createOrder(order: NormalizedOrderPayload): Promise<CourierOrderResult> {
    return this.callWithAuthRetry(() =>
      retryWithBackoff(
        async () => {
          try {
            const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
            const payload: UBManifestRequest = {
              customerCode: this.cfg.customerCode,
              orderNumber: order.externalOrderId,
              declaredValue: order.package.value,
              itemDescription: order.package.description,
              // COD: collectableValue = codAmount, PREPAID = 0
              collectableValue: order.paymentMode === 'COD' ? (order.codAmount ?? 0) : 0,
              height: order.package.height,
              length: order.package.length,
              breadth: order.package.width,
              pieces: 1,
              weight: order.package.weight,
              serviceType: order.serviceType ?? 'SDD',
              payMode: order.paymentMode === 'COD' ? 'COD' : 'PREPAID',
              // Shipper
              shprName: order.sender.name,
              shprMobile: parseInt(order.sender.phone, 10),
              shprEmail: '',
              shprAddress: order.sender.address,
              shprAddressType: 'Seller',
              shprCity: order.sender.city,
              shprState: order.sender.state,
              shprCountry: 'INDIA',
              shprPincode: parseInt(order.sender.pincode, 10),
              // Consignee
              consName: order.receiver.name,
              consMobile: parseInt(order.receiver.phone, 10),
              consEmail: '',
              consAddress: order.receiver.address,
              consAddressType: 'Home',
              consCity: order.receiver.city,
              consState: order.receiver.state,
              consCountry: 'INDIA',
              consPincode: parseInt(order.receiver.pincode, 10),
              // Return = same as sender
              rtnName: order.sender.name,
              rtnMobile: parseInt(order.sender.phone, 10),
              rtnEmail: '',
              rtnAddress: order.sender.address,
              rtnAddressType: 'Seller',
              rtnCity: order.sender.city,
              rtnState: order.sender.state,
              rtnCountry: 'INDIA',
              rtnPincode: parseInt(order.sender.pincode, 10),
              // Invoice
              invoiceNumber: order.externalOrderId,
              invoiceDate: today,
              invoiceValue: order.package.value,
              itemQuantity: 1,
            };

            // Manifest API accepts an array
            const response = await this.client.post<UBManifestResponseItem[]>(
              '/api/v1/services/manifest/',
              [payload]
            );

            const result = Array.isArray(response.data) ? response.data[0] : response.data as UBManifestResponseItem;

            if (!result) {
              throw new AppError(
                ERROR_CODES.COURIER_REQUEST_ERROR,
                'UrbaneBolt returned empty manifest response',
                400
              );
            }

            // Extract AWB from response (field name varies — check both common variants)
            const awb = (result.awb ?? result.AWB ?? '') as string;

            if (!awb) {
              logger.warn({ result }, 'UrbaneBolt manifest response missing AWB');
            }

            return {
              courierOrderId: awb || order.externalOrderId,
              awbNumber: awb,
              rawResponse: result,
            };
          } catch (err) {
            if (err instanceof AppError) throw err;
            this.mapCourierError(err, 'createOrder');
          }
        },
        this.cfg.retryAttempts,
        this.cfg.retryDelayMs
      )
    );
  }

  async trackOrder(awbNumber: string): Promise<CourierTrackResult> {
    return this.callWithAuthRetry(() =>
      retryWithBackoff(
        async () => {
          try {
            // Tracking API uses AWB as a query parameter
            const response = await this.client.get<UBTrackResponse>(
              `/api/v1/services/tracking-pub/?awb=${awbNumber}`
            );
            const data = response.data;
            const status = data.currentStatus ?? data.status ?? 'UNKNOWN';
            return {
              status,
              rawResponse: data,
            };
          } catch (err) {
            this.mapCourierError(err, 'trackOrder');
          }
        },
        this.cfg.retryAttempts,
        this.cfg.retryDelayMs
      )
    );
  }

  async cancelOrder(awbNumber: string): Promise<CourierCancelResult> {
    return this.callWithAuthRetry(() =>
      retryWithBackoff(
        async () => {
          try {
            // Cancellation API accepts AWB as a string field
            const response = await this.client.post<UBCancelResponse>(
              '/api/v1/services/cancel/',
              { awbs: awbNumber }
            );
            const data = response.data;
            const success = data.success ?? (data.status === 'success');
            return {
              success,
              rawResponse: data,
            };
          } catch (err) {
            this.mapCourierError(err, 'cancelOrder');
          }
        },
        this.cfg.retryAttempts,
        this.cfg.retryDelayMs
      )
    );
  }
}
