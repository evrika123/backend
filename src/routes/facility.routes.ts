import { Router } from 'express';
import {
    getFacilities,
    getFacilityById,
    createFacility,
    updateFacility,
    deleteFacility,
} from '../controllers/facility.controller';

const router = Router();

router.get('/', getFacilities);
router.get('/:id', getFacilityById);
router.post('/', createFacility);
router.put('/:id', updateFacility);
router.delete('/:id', deleteFacility);

export default router;