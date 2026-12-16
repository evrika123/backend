import { Router } from 'express';
import { exportStatsCsvController, getStatsOverviewController } from '../controllers/stats.controller';
import { authenticateJwt, authorizeRoles } from '../middleware/auth.middleware';

const router = Router();

router.get('/overview', authenticateJwt, authorizeRoles('ADMIN'), getStatsOverviewController);
router.get('/export.csv', authenticateJwt, authorizeRoles('ADMIN'), exportStatsCsvController);

export default router;
