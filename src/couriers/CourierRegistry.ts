import { CourierAdapter } from './CourierAdapter';
import { AppError } from '../errors/AppError';
import { ERROR_CODES } from '../errors/errorTypes';

class CourierRegistryClass {
  private adapters = new Map<string, CourierAdapter>();

  register(key: string, adapter: CourierAdapter): void {
    this.adapters.set(key, adapter);
  }

  getAdapter(key: string): CourierAdapter {
    const adapter = this.adapters.get(key);
    if (!adapter) {
      throw new AppError(
        ERROR_CODES.UNSUPPORTED_COURIER,
        `Unsupported courier: "${key}". Supported: ${this.getSupportedCouriers().join(', ')}`,
        400,
        { courier_partner: `Must be one of: ${this.getSupportedCouriers().join(', ')}` }
      );
    }
    return adapter;
  }

  getSupportedCouriers(): string[] {
    return Array.from(this.adapters.keys());
  }
}

export const CourierRegistry = new CourierRegistryClass();
