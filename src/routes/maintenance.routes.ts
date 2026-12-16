import { Router } from 'express';
import {
  createMaintenanceBlockController,
  deleteMaintenanceBlockController,
  getMaintenanceBlocksController,
} from '../controllers/maintenance.controller';
import { authenticateJwt, authorizeRoles } from '../middleware/auth.middleware';

const router = Router();

router.get('/', getMaintenanceBlocksController);
router.post('/', authenticateJwt, authorizeRoles('ADMIN'), createMaintenanceBlockController);
router.delete('/:id', authenticateJwt, authorizeRoles('ADMIN'), deleteMaintenanceBlockController);

export default router;
