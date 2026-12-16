import { Request, Response } from 'express';
import { BookingServiceError } from '../services/booking.service';
import { buildStatsCsv, getStatsOverview, parseStatsDateRange } from '../services/stats.service';

const handleError = (res: Response, error: unknown, context: string): Response => {
  if (error instanceof BookingServiceError) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  console.error(`${context}:`, error);
  return res.status(500).json({ error: 'A apărut o eroare internă.' });
};

export const getStatsOverviewController = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const range = parseStatsDateRange(req.query.from, req.query.to);
    const overview = await getStatsOverview(range);
    return res.status(200).json(overview);
  } catch (error) {
    return handleError(res, error, 'Eroare getStatsOverview');
  }
};

export const exportStatsCsvController = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const range = parseStatsDateRange(req.query.from, req.query.to);
    const overview = await getStatsOverview(range);
    const csv = buildStatsCsv(overview);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="campus-sports-stats-${range.fromStr}_${range.toStr}.csv"`,
    );
    return res.status(200).send(csv);
  } catch (error) {
    return handleError(res, error, 'Eroare exportStatsCsv');
  }
};
