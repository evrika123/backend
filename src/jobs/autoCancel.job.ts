import { Request, Response } from 'express';
import { prisma } from '../config/db';
import { BookingServiceError, getCampusNowParts, getSlotWallMs } from '../services/booking.service';
import { markNoShow } from '../services/penalty.service';

let sweepInProgress = false;

export const runAutoCancelSweep = async (): Promise<number> => {
  const now = new Date();
  const campusNow = getCampusNowParts(now);

  // 1. Finalizează rezervările CHECKED_IN al căror interval s-a încheiat deja
  const checkedInCandidates = await prisma.bookings.findMany({
    where: {
      status: 'CHECKED_IN',
      booking_date: { lte: campusNow.todayUtcDate },
    },
    select: {
      id: true,
      booking_date: true,
      time_slots: { select: { end_time: true } },
    },
  });

  const completedIds = checkedInCandidates
    .filter((b) => campusNow.wallMs >= getSlotWallMs(b.booking_date, b.time_slots.end_time))
    .map((b) => b.id);

  if (completedIds.length > 0) {
    await prisma.bookings.updateMany({
      where: { id: { in: completedIds }, status: 'CHECKED_IN' },
      data: { status: 'COMPLETED' },
    });
  }

  // 2. Marchează NO_SHOW rezervările CONFIRMED fără check-in la +15 min de la început
  const candidates = await prisma.bookings.findMany({
    where: {
      status: 'CONFIRMED',
      booking_date: { lte: campusNow.todayUtcDate },
    },
    include: { time_slots: { select: { start_time: true } } },
  });

  let processed = 0;
  for (const booking of candidates) {
    const startsWallMs = getSlotWallMs(booking.booking_date, booking.time_slots.start_time);
    if (startsWallMs + 15 * 60 * 1000 > campusNow.wallMs) continue;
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
