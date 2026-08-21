# Multi-Courier Integration Platform

A production-quality Node.js/TypeScript backend that exposes a unified, courier-agnostic REST API for e-commerce logistics. UrbaneBolt is the first integration; adding any new courier requires only a single new file and one registry line.

## Tech Stack

- **Runtime:** Node.js 18+, TypeScript 7
- **Framework:** Express 5
- **Database:** PostgreSQL via Prisma 6
- **Queue:** BullMQ + Redis (bulk async processing)
- **Validation:** Zod 4
- **HTTP client:** Axios
- **Logging:** Pino

---

## Setup

### Prerequisites

- Node.js 18+
- PostgreSQL (running locally or remote)
- Redis (running locally or remote)

### Install

```bash
npm install
cp .env.example .env
# Edit .env with DB, Redis, and UrbaneBolt credentials (see table below)
```

### UrbaneBolt UAT Credentials

Use the following against the UrbaneBolt UAT environment:

| Variable | Value |
|---|---|
| `URBANEBOLT_BASE_URL` | `https://uat.urbanebolt.in` |
| `URBANEBOLT_USERNAME` | `info@urbanebolt.com` |
| `URBANEBOLT_PASSWORD` | `your_urbanebolt_password` |
| `URBANEBOLT_CUSTOMER_CODE` | `UEBCUS0008` |

> To test without UrbaneBolt credentials, use `"courierPartner": "mockcourier"` in all requests. MockCourier requires no credentials and returns deterministic responses.

### Database

```bash
# Generate Prisma client
npm run db:generate

# Run migrations (creates tables)
npm run db:migrate
```

### Run

```bash
# Development (hot reload)
npm run dev

# Production
npm run build && npm start
```

---

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `PORT` | Server port | `3000` |
| `DATABASE_URL` | PostgreSQL connection string | — |
| `REDIS_URL` | Redis connection string | — |
| `URBANEBOLT_BASE_URL` | UrbaneBolt UAT base URL | — |
| `URBANEBOLT_USERNAME` | UrbaneBolt login username | — |
| `URBANEBOLT_PASSWORD` | UrbaneBolt login password | — |
| `URBANEBOLT_CUSTOMER_CODE` | UrbaneBolt customer code | — |
| `RETRY_ATTEMPTS` | Courier API retry count | `3` |
| `RETRY_DELAY_MS` | Base retry delay (ms), doubles each attempt | `500` |
| `BULK_WORKER_CONCURRENCY` | BullMQ worker concurrency | `10` |

---

## API Endpoints

All responses follow this shape:

**Success:**
```json
{ "success": true, "data": { ... } }
```

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable message",
    "fields": { "field_name": "Error detail" },
    "request_id": "uuid"
  }
}
```

### Create Order

```
POST /api/v1/orders
```

**Body:**
```json
{
  "externalOrderId": "ORD-001",
  "courierPartner": "urbanebolt",
  "sender": {
    "name": "Alice", "phone": "9999999999", "address": "123 Sender St",
    "city": "Mumbai", "pincode": "400001", "state": "Maharashtra"
  },
  "receiver": {
    "name": "Bob", "phone": "8888888888", "address": "456 Receiver Rd",
    "city": "Delhi", "pincode": "110001", "state": "Delhi"
  },
  "package": {
    "weight": 1.5, "length": 20, "width": 15, "height": 10,
    "value": 500, "description": "Electronics"
  },
  "paymentMode": "PREPAID"
}
```

### Track Order

```
GET /api/v1/orders/:order_id/track
```

`order_id` is the internal UUID returned by POST /api/v1/orders.

### Cancel Order

```
POST /api/v1/orders/:order_id/cancel
```

### Bulk Create (async)

```
POST /api/v1/orders/bulk
```

**Body:**
```json
{
  "orders": [
    {
      "externalOrderId": "ORD-001",
      "courierPartner": "urbanebolt",
      "sender": { "name": "Alice", "phone": "9999999999", "address": "123 Sender St", "city": "Mumbai", "pincode": "400001", "state": "Maharashtra" },
      "receiver": { "name": "Bob", "phone": "8888888888", "address": "456 Receiver Rd", "city": "Delhi", "pincode": "110001", "state": "Delhi" },
      "package": { "weight": 1.5, "length": 20, "width": 15, "height": 10, "value": 500, "description": "Electronics" },
      "paymentMode": "PREPAID"
    }
  ]
}
```

Returns immediately with HTTP 202:
```json
{
  "success": true,
  "data": {
    "batch_id": "uuid",
    "accepted": 5,
    "message": "Orders accepted for processing. Poll /batch/:batch_id for results."
  }
}
```

### Poll Batch Status

```
GET /api/v1/orders/batch/:batch_id
```

Returns per-order results once processing completes.

---

## How to Add a New Courier

1. Create `src/couriers/<name>/<Name>Adapter.ts` implementing `CourierAdapter`:

```typescript
import { CourierAdapter, NormalizedOrderPayload, CourierOrderResult, CourierTrackResult, CourierCancelResult } from '../CourierAdapter';

export class DelhiveryAdapter implements CourierAdapter {
  async authenticate(): Promise<void> { /* ... */ }
  async createOrder(order: NormalizedOrderPayload): Promise<CourierOrderResult> { /* ... */ }
  async trackOrder(courierOrderId: string): Promise<CourierTrackResult> { /* ... */ }
  async cancelOrder(courierOrderId: string): Promise<CourierCancelResult> { /* ... */ }
}
```

2. Register it in `src/index.ts`:

```typescript
CourierRegistry.register('delhivery', new DelhiveryAdapter(config.delhivery));
```

3. Add any new env vars to `.env.example` and `src/config/index.ts`.

**That's it.** No changes to controllers, services, DTOs, or existing adapters.

---

## Testing

```bash
npm test
```

Tests use mocked Prisma and BullMQ — no live DB or Redis needed.

---

## Assumptions

- **Return address** defaults to the sender address. UrbaneBolt requires a return address on every shipment; callers do not need to provide one separately.
- **Service type** defaults to `SDD` (Same Day Delivery). Callers can override it by passing `serviceType` in the request body.
- **AWB number** is used as the identifier for tracking and cancellation calls to UrbaneBolt, since that is what their API expects. The internal order UUID is used for all internal API calls.
- **Bulk orders are processed asynchronously** — the caller must poll `GET /api/v1/orders/batch/:batch_id` for results. This was chosen over a synchronous response to keep the HTTP layer responsive under high courier latency.
- **Failed orders can be retried** — if an order with a given `externalOrderId` previously failed, resubmitting the same `externalOrderId` will retry it rather than returning a duplicate error.

---

## UrbaneBolt API Reference

API docs: https://documenter.getpostman.com/view/19172174/2sAYHzFhxb

| Operation | Method | Endpoint |
|---|---|---|
| Auth | POST | `/api/v1/auth/getToken/` |
| Create order | POST | `/api/v1/services/manifest/` |
| Track | GET | `/api/v1/services/tracking-pub/?awb={awb}` |
| Cancel | POST | `/api/v1/services/cancel/` |
