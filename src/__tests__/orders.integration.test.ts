// Set env vars before any module loads
process.env['DATABASE_URL'] = 'postgresql://test:test@localhost/test';
process.env['REDIS_URL'] = 'redis://localhost:6379';
process.env['URBANEBOLT_BASE_URL'] = 'https://test.example.com';
process.env['URBANEBOLT_USERNAME'] = 'test';
process.env['URBANEBOLT_PASSWORD'] = 'test';

import request from 'supertest';
import express from 'express';
import { CourierRegistry } from '../couriers/CourierRegistry';
import { MockCourierAdapter } from '../couriers/mockcourier/MockCourierAdapter';
import ordersRouter from '../api/routes/orders.routes';
import { errorHandler } from '../errors/errorHandler';

// Mock BullMQ queue so tests run without Redis
jest.mock('../jobs/queue', () => ({
  orderQueue: {
    add: jest.fn().mockResolvedValue({ id: 'job-1' }),
  },
}));

// Mock Prisma so tests run without a real database
jest.mock('../db/client', () => ({
  prisma: {
    order: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
    trackingHistory: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

import { prisma } from '../db/client';
const mockPrisma = prisma as jest.Mocked<typeof prisma>;

// Register mock courier for tests
CourierRegistry.register('mockcourier', new MockCourierAdapter());

const app = express();
app.use(express.json());
app.use('/api/v1/orders', ordersRouter);
app.use(errorHandler);

const validOrder = {
  externalOrderId: 'TEST-001',
  courierPartner: 'mockcourier',
  sender: {
    name: 'Alice',
    phone: '9999999999',
    address: '123 Sender St',
    city: 'Mumbai',
    pincode: '400001',
    state: 'Maharashtra',
  },
  receiver: {
    name: 'Bob',
    phone: '8888888888',
    address: '456 Receiver Rd',
    city: 'Delhi',
    pincode: '110001',
    state: 'Delhi',
  },
  package: {
    weight: 1.5,
    length: 20,
    width: 15,
    height: 10,
    value: 500,
    description: 'Electronics',
  },
  paymentMode: 'PREPAID',
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('POST /api/v1/orders', () => {
  it('creates an order successfully with mockcourier', async () => {
    (mockPrisma.order.findUnique as jest.Mock).mockResolvedValue(null);
    const fakeOrder = {
      id: 'uuid-1',
      externalOrderId: 'TEST-001',
      courierPartner: 'mockcourier',
      status: 'CREATED',
      courierOrderId: null,
      awbNumber: null,
      requestPayload: {},
      responsePayload: null,
      errorMessage: null,
      batchId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    (mockPrisma.order.upsert as jest.Mock).mockResolvedValue(fakeOrder);
    (mockPrisma.order.update as jest.Mock).mockResolvedValue({
      ...fakeOrder,
      courierOrderId: 'MOCK-ABC123',
      awbNumber: 'AWB-XYZ456',
    });

    const res = await request(app)
      .post('/api/v1/orders')
      .send(validOrder)
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.awbNumber).toMatch(/^AWB-/);
    expect(res.body.data.status).toBe('CREATED');
  });

  it('returns 400 VALIDATION_ERROR for missing fields', async () => {
    const res = await request(app)
      .post('/api/v1/orders')
      .send({ courierPartner: 'mockcourier' })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields).toBeDefined();
  });

  it('returns 400 UNSUPPORTED_COURIER for unknown courier', async () => {
    const res = await request(app)
      .post('/api/v1/orders')
      .send({ ...validOrder, externalOrderId: 'TEST-002', courierPartner: 'fakecourier' })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNSUPPORTED_COURIER');
  });

  it('returns 409 DUPLICATE_ORDER when same externalOrderId already exists', async () => {
    (mockPrisma.order.findUnique as jest.Mock).mockResolvedValue({
      id: 'uuid-1',
      externalOrderId: 'TEST-001',
      status: 'CREATED',
    });

    const res = await request(app)
      .post('/api/v1/orders')
      .send(validOrder)
      .expect(409);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('DUPLICATE_ORDER');
  });
});

describe('GET /api/v1/orders/:order_id/track', () => {
  it('returns 404 ORDER_NOT_FOUND for non-existent order', async () => {
    (mockPrisma.order.findUnique as jest.Mock).mockResolvedValue(null);

    const res = await request(app)
      .get('/api/v1/orders/nonexistent-id/track')
      .expect(404);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('tracks an order successfully', async () => {
    (mockPrisma.order.findUnique as jest.Mock).mockResolvedValue({
      id: 'uuid-1',
      externalOrderId: 'TEST-001',
      courierPartner: 'mockcourier',
      courierOrderId: 'MOCK-ABC123',
      status: 'CREATED',
    });
    (mockPrisma.$transaction as jest.Mock).mockResolvedValue([
      { id: 'uuid-1', status: 'IN_TRANSIT' },
    ]);
    (mockPrisma.trackingHistory.findMany as jest.Mock).mockResolvedValue([]);

    const res = await request(app)
      .get('/api/v1/orders/uuid-1/track')
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.order).toBeDefined();
  });
});

describe('POST /api/v1/orders/:order_id/cancel', () => {
  it('returns 404 for non-existent order', async () => {
    (mockPrisma.order.findUnique as jest.Mock).mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/orders/nonexistent-id/cancel')
      .expect(404);

    expect(res.body.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('cancels an order successfully', async () => {
    (mockPrisma.order.findUnique as jest.Mock).mockResolvedValue({
      id: 'uuid-1',
      courierPartner: 'mockcourier',
      courierOrderId: 'MOCK-ABC123',
      status: 'CREATED',
    });
    (mockPrisma.order.update as jest.Mock).mockResolvedValue({
      id: 'uuid-1',
      status: 'CANCELLED',
    });

    const res = await request(app)
      .post('/api/v1/orders/uuid-1/cancel')
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('CANCELLED');
  });
});

describe('POST /api/v1/orders/bulk', () => {
  it('returns 400 VALIDATION_ERROR for empty orders array', async () => {
    const res = await request(app)
      .post('/api/v1/orders/bulk')
      .send({ orders: [] })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR for more than 100 orders', async () => {
    const orders = Array.from({ length: 101 }, (_, i) => ({
      ...validOrder,
      externalOrderId: `BULK-${i}`,
    }));

    const res = await request(app)
      .post('/api/v1/orders/bulk')
      .send({ orders })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
