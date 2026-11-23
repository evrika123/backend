import { Router } from 'express';
import {
  getBookings,
  getAcademicBlocks,
  getWaitlist,
  getPenalties,
  createBooking,
  checkInWithPin,
  triggerNoShow,
  createAcademicBlock,
  deleteAcademicBlock,
  cancelBooking,
} from '../controllers/booking.controller';

const router = Router();

// Bookings
router.get('/bookings', getBookings);
router.post('/bookings', createBooking);
router.post('/bookings/check-in', checkInWithPin);
router.post('/bookings/:id/no-show', triggerNoShow);
router.post('/bookings/:id/cancel', cancelBooking);

// Academic blocks
router.get('/academic-blocks', getAcademicBlocks);
router.post('/academic-blocks', createAcademicBlock);
router.delete('/academic-blocks/:id', deleteAcademicBlock);

// Waitlist & Penalties
router.get('/waitlist', getWaitlist);
router.get('/penalties', getPenalties);

export default router;
