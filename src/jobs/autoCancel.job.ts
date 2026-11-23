import { Request, Response } from 'express';
import { prisma } from '../config/db';
import { BookingServiceError } from '../services/booking.service';
import { markNoShow } from '../services/penalty.service';

let sweepInProgress = false;

export const runAutoCancelSweep = async (): Promise<number> => {
  const now = new Date();
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const candidates = await prisma.bookings.findMany({
    where: {
      status: 'CONFIRMED',
      booking_date: { lte: today },
    },
    include: { time_slots: { select: { start_time: true } } },
  });

  let processed = 0;
  for (const booking of candidates) {
    const startsAt = new Date(
      `${booking.booking_date.toISOString().slice(0, 10)}T${booking.time_slots.start_time.toISOString().slice(11, 19)}Z`,
    );
    if (startsAt.getTime() + 15 * 60 * 1000 > now.getTime()) continue;
    try {
      await markNoShow(booking.id);
      processed += 1;
    } catch (error) {
      if (!(error instanceof BookingServiceError) || error.statusCode !== 409) {
        throw error;
      }
    }
  }
  return processed;
};

export const autoCancelSweep = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const processed = await runAutoCancelSweep();
    return res.status(200).json({ processed });
  } catch (error) {
    console.error('Eroare autoCancelSweep:', error);
    return res.status(500).json({ error: 'Eroare la rularea procesării automate.' });
  }
};

export const startAutoCancelJob = (): NodeJS.Timeout =>
  setInterval(() => {
    if (sweepInProgress) return;
    sweepInProgress = true;
    void runAutoCancelSweep()
      .catch((error: unknown) => {
        console.error('Eroare job auto-cancel:', error);
      })
      .finally(() => {
        sweepInProgress = false;
      });
  }, 60_000);
