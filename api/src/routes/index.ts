import Router from 'koa-router';
import { CarController } from '../controllers/CarController';

const router = new Router();

router.post('/cars', CarController.create);
router.put('/cars/:id', CarController.update);
router.delete('/cars/:id', CarController.delete);
router.get('/cars', CarController.list);
router.post('/cars/export', CarController.export);
router.get('/audit', CarController.getLogs);

export default router;
