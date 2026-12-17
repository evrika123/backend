import { Request, Response } from 'express';
import { BookingServiceError } from '../services/booking.service';
import {
  createMaintenanceBlock,
  CreateMaintenanceInput,
  deleteMaintenanceBlock,
  listMaintenanceBlocks,
} from '../services/maintenance.service';

const handleError = (res: Response, error: unknown, context: string): Response => {
  if (error instanceof BookingServiceError) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  console.error(`${context}:`, error);
  return res.status(500).json({ error: 'A apărut o eroare internă.' });
};

export const getMaintenanceBlocksController = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const rawFacilityId = req.query.facilityId;
    if (rawFacilityId !== undefined && typeof rawFacilityId !== 'string') {
      return res.status(400).json({ error: 'Parametrul facilityId trebuie să fie un singur UUID.' });
    }
    const items = await listMaintenanceBlocks(rawFacilityId);
    return res.status(200).json(items);
  } catch (error) {
    return handleError(res, error, 'Eroare getMaintenanceBlocks');
  }
};

export const createMaintenanceBlockController = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    const result = await createMaintenanceBlock(req.user.id, req.body as CreateMaintenanceInput);
    return res.status(201).json({
      ...result.block,
      cancelledBookingsCount: result.cancelledBookingsCount,
      expiredWaitlistCount: result.expiredWaitlistCount,
    });
  } catch (error) {
    return handleError(res, error, 'Eroare createMaintenanceBlock');
  }
};

export const deleteMaintenanceBlockController = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    await deleteMaintenanceBlock(req.params.id);
    return res.status(204).send();
  } catch (error) {
    return handleError(res, error, 'Eroare deleteMaintenanceBlock');
  }
};
