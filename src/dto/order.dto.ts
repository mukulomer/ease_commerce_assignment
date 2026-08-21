import { z } from 'zod';

const AddressSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(10).max(15),
  address: z.string().min(1),
  city: z.string().min(1),
  pincode: z.string().min(6).max(6),
  state: z.string().min(1),
});

const PackageSchema = z.object({
  weight: z.number().positive(),
  length: z.number().positive(),
  width: z.number().positive(),
  height: z.number().positive(),
  value: z.number().positive(),
  description: z.string().min(1),
});

export const CreateOrderSchema = z.object({
  externalOrderId: z.string().min(1),
  courierPartner: z.string().min(1),
  sender: AddressSchema,
  receiver: AddressSchema,
  package: PackageSchema,
  paymentMode: z.enum(['PREPAID', 'COD']),
  codAmount: z.number().optional(),
  serviceType: z.string().optional(),
});

export type CreateOrderDto = z.infer<typeof CreateOrderSchema>;

export const BulkOrderSchema = z.object({
  orders: z.array(CreateOrderSchema).min(1).max(100),
});

export type BulkOrderDto = z.infer<typeof BulkOrderSchema>;
