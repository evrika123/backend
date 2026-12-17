import { Request, Response } from 'express';
import { prisma } from '../config/db';
import { BookingServiceError, getCampusNowParts, getSlotWallMs } from '../services/booking.service';
import { notifyBookingReminder2h } from '../services/notification.service';
import { markNoShow } from '../services/penalty.service';

const REMINDER_LEAD_MS = 2 * 60 * 60 * 1000;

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

export const runReminderSweep = async (): Promise<number> => {
  const now = new Date();
  const campusNow = getCampusNowParts(now);
  const tomorrowUtcDate = new Date(campusNow.todayUtcDate.getTime() + 24 * 60 * 60 * 1000);

  const upcoming = await prisma.bookings.findMany({
    where: {
      status: 'CONFIRMED',
      booking_date: { gte: campusNow.todayUtcDate, lte: tomorrowUtcDate },
    },
    select: {
      id: true,
      user_id: true,
      booking_date: true,
      pin_code: true,
      users: { select: { email: true } },
      time_slots: {
        select: {
          start_time: true,
          facilities: { select: { name: true } },
        },
      },
    },
  });

  let remindersSent = 0;
  for (const booking of upcoming) {
    const diffMs = getSlotWallMs(booking.booking_date, booking.time_slots.start_time) - campusNow.wallMs;
    if (diffMs <= 0 || diffMs > REMINDER_LEAD_MS) continue;
    const sent = await notifyBookingReminder2h({
      userId: booking.user_id,
      recipientEmail: booking.users.email,
      bookingId: booking.id,
      facilityName: booking.time_slots.facilities.name,
      bookingDate: booking.booking_date.toISOString().slice(0, 10),
      hour: booking.time_slots.start_time.toISOString().slice(11, 16),
      pinCode: booking.pin_code,
    });
    if (sent) remindersSent += 1;
  }
  return remindersSent;
};

export const autoCancelSweep = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const processed = await runAutoCancelSweep();
    const remindersSent = await runReminderSweep();
    return res.status(200).json({ processed, remindersSent });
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
      .then(() => runReminderSweep())
      .catch((error: unknown) => {
        console.error('Eroare job auto-cancel:', error);
      })
      .finally(() => {
        sweepInProgress = false;
      });
  }, 60_000);
