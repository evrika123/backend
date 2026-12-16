import { Router } from 'express';
import {
  cancelBookingController,
  checkInWithPin,
  createAcademicBlock,
  createBookingController,
  deleteAcademicBlock,
  getAcademicBlocks,
  getBookings,
  getPenalties,
  getWaitlist,
  joinWaitlistController,
  leaveWaitlistController,
  triggerNoShow,
} from '../controllers/booking.controller';
import { autoCancelSweep } from '../jobs/autoCancel.job';
import { authenticateJwt, authorizeRoles } from '../middleware/auth.middleware';

const router = Router();

router.get('/bookings/my', authenticateJwt, getBookings);
router.get('/bookings', authenticateJwt, authorizeRoles('ADMIN'), getBookings);
router.post('/bookings', authenticateJwt, authorizeRoles('STUDENT'), createBookingController);
router.post('/bookings/check-in', authenticateJwt, authorizeRoles('ADMIN'), checkInWithPin);
router.post('/bookings/:id/no-show', authenticateJwt, authorizeRoles('ADMIN'), triggerNoShow);
router.patch('/bookings/:id/cancel', authenticateJwt, cancelBookingController);
router.post('/bookings/:id/cancel', authenticateJwt, cancelBookingController);
router.post('/bookings/auto-cancel-sweep', authenticateJwt, authorizeRoles('ADMIN'), autoCancelSweep);

router.get('/academic-blocks', getAcademicBlocks);
router.post(
  '/academic-blocks',
  authenticateJwt,
  authorizeRoles('PROFESSOR', 'ADMIN'),
  createAcademicBlock,
);
router.delete(
  '/academic-blocks/:id',
  authenticateJwt,
  authorizeRoles('PROFESSOR', 'ADMIN'),
  deleteAcademicBlock,
);

router.get('/waitlist/my', authenticateJwt, getWaitlist);
router.get('/waitlist', authenticateJwt, authorizeRoles('ADMIN'), getWaitlist);
router.post('/waitlist', authenticateJwt, authorizeRoles('STUDENT'), joinWaitlistController);
router.delete('/waitlist/:id', authenticateJwt, leaveWaitlistController);
router.get('/penalties', authenticateJwt, getPenalties);

export default router;
