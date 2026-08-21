# Architecture & Design

## Pattern: Strategy + Registry

The core of the system is a `CourierAdapter` interface with four operations: `authenticate`, `createOrder`, `trackOrder`, `cancelOrder`. Every courier partner implements this interface in isolation. A `CourierRegistry` (a `Map<string, CourierAdapter>`) populated at startup maps string keys like `"urbanebolt"` to adapter instances.

**Adding a new courier = one new file + one registry line.** Controllers, services, DTOs, and existing adapters are untouched. This satisfies the assignment requirement that new integrations require "minimal code changes."

## Async Bulk Processing

`POST /api/v1/orders/bulk` validates the payload, generates a `batch_id`, and enqueues each order as an independent BullMQ job before returning HTTP 202 immediately. A worker (concurrency: 10, configurable) processes jobs in parallel. The caller polls `GET /api/v1/orders/batch/:batch_id` for per-order results.

**Why async over synchronous `Promise.allSettled`:**  
Async keeps the HTTP layer responsive regardless of courier latency, supports per-job retries, and survives server restarts (jobs persist in Redis). The tradeoff is the caller must poll — documented in the 202 response.

## Database Schema

Two tables:

- **`orders`** — one row per shipment. Includes internal UUID, caller's `external_order_id` (unique — idempotency key), courier partner, AWB/tracking number, status enum, full JSON request/response for audit, and timestamps.
- **`tracking_history`** — append-only. One row per status event, with raw courier payload and timestamp. Multiple rows per order as tracking is polled.

## Error Handling

Every error thrown anywhere in the app is caught by a single Express error middleware that formats it into a normalized JSON shape: `{ success, error: { code, message, fields, request_id } }`. Raw courier error payloads are never exposed to clients — they are caught in the adapter and re-mapped to `COURIER_REQUEST_ERROR` or `COURIER_UNAVAILABLE`. Auth failures trigger one re-authenticate + retry automatically.

## Trade-offs

| Decision | Chosen | Alternative | Why |
|---|---|---|---|
| Framework | Express | NestJS | Simpler, no magic, easier to understand the flow |
| ORM | Prisma | TypeORM | Type-safe, schema-first, cleaner migrations |
| Queue | BullMQ + Redis | In-process async | Survives restarts, per-job retry, responsive HTTP |
| Runner | tsx | ts-node-dev | Compatible with TypeScript 7 |
| Test transform | babel-jest | ts-jest | ts-jest doesn't yet support TypeScript 7 |
