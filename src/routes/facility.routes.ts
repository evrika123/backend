import { Router } from 'express';
import {
    getFacilities,
    getFacilityById,
    getFacilitySlots,
    getFacilityWeeklySlots,
    createFacility,
    updateFacility,
    deleteFacility,
} from '../controllers/facility.controller';
import { authenticateJwt, authorizeRoles } from '../middleware/auth.middleware';

const router = Router();

router.get('/', getFacilities);
router.get('/:id/weekly-slots', getFacilityWeeklySlots);
router.get('/:id/slots', getFacilitySlots);
router.get('/:id', getFacilityById);
router.post('/', authenticateJwt, authorizeRoles('ADMIN'), createFacility);
router.put('/:id', authenticateJwt, authorizeRoles('ADMIN'), updateFacility);
router.delete('/:id', authenticateJwt, authorizeRoles('ADMIN'), deleteFacility);

export default router;
