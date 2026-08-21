import { Router } from 'express';
import { OrdersController } from '../controllers/orders.controller';

const router = Router();

router.post('/', OrdersController.createOrder);
router.post('/bulk', OrdersController.bulkCreateOrders);
router.get('/batch/:batch_id', OrdersController.getBatchStatus);
router.get('/:order_id/track', OrdersController.trackOrder);
router.post('/:order_id/cancel', OrdersController.cancelOrder);

export default router;
