import { Request, Response } from 'express';
import { BookingServiceError } from '../services/booking.service';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notification.service';

const handleError = (res: Response, error: unknown, context: string): Response => {
  if (error instanceof BookingServiceError) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  console.error(`${context}:`, error);
  return res.status(500).json({ error: 'A apărut o eroare internă.' });
};

export const getMyNotificationsController = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    const unreadOnly = req.query.unreadOnly === 'true';
    const data = await listUserNotifications(req.user.id, unreadOnly);
    return res.status(200).json(data);
  } catch (error) {
    return handleError(res, error, 'Eroare getMyNotifications');
  }
};

export const markNotificationReadController = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    const result = await markNotificationRead(req.params.id, req.user.id);
    return res.status(200).json(result);
  } catch (error) {
    return handleError(res, error, 'Eroare markNotificationRead');
  }
};

export const markAllNotificationsReadController = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    const result = await markAllNotificationsRead(req.user.id);
    return res.status(200).json(result);
  } catch (error) {
    return handleError(res, error, 'Eroare markAllNotificationsRead');
  }
};
