import { Router } from 'express';
import { getUsers, login } from '../controllers/auth.controller';

const router = Router();

router.get('/users', getUsers);
router.post('/login', login);

export default router;

