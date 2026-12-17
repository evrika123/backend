import { Router } from 'express';
import {
  getMyNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
} from '../controllers/notification.controller';
import { authenticateJwt } from '../middleware/auth.middleware';

const router = Router();

router.get('/my', authenticateJwt, getMyNotificationsController);
router.patch('/read-all', authenticateJwt, markAllNotificationsReadController);
router.patch('/:id/read', authenticateJwt, markNotificationReadController);

export default router;
