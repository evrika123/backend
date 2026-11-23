import { Router } from 'express';
import { getUsers, login } from '../controllers/auth.controller';
import { authenticateJwt, authorizeRoles } from '../middleware/auth.middleware';

const router = Router();

router.get('/users', authenticateJwt, authorizeRoles('ADMIN'), getUsers);
router.post('/login', login);

export default router;

