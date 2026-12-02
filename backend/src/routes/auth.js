import { Router } from 'express';
import { getUsers, login, me } from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.get('/users',  getUsers);
router.post('/login', authLimiter, login);
router.get('/me',     authenticate, me);

export default router;
