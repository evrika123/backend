import { prisma } from '../config/db';
import {
  BookingServiceError,
  getCampusNowParts,
  getSlotWallMs,
  lockBookingSlot,
  promoteWaitlist,
  UUID_REGEX,
} from './booking.service';

export const markNoShow = async (bookingId: string) => {
  if (!UUID_REGEX.test(bookingId)) {
    throw new BookingServiceError('ID-ul rezervării nu este valid.', 400);
  }
  return prisma.$transaction(async (tx) => {
    let booking = await tx.bookings.findUnique({ where: { id: bookingId } });
    if (!booking) throw new BookingServiceError('Rezervarea nu există.', 404);

    await lockBookingSlot(tx, booking.slot_id, booking.booking_date);

    booking = await tx.bookings.findUnique({ where: { id: bookingId } });
    if (!booking || booking.status !== 'CONFIRMED') {
      throw new BookingServiceError('Rezervarea nu este în așteptarea check-in-ului.', 409);
    }

    const now = new Date();
    const campusNow = getCampusNowParts(now);
    const slot = await tx.time_slots.findUnique({
      where: { id: booking.slot_id },
      select: { start_time: true },
    });
    if (!slot) throw new BookingServiceError('Slotul rezervării nu mai există.', 404);
    const startsWallMs = getSlotWallMs(booking.booking_date, slot.start_time);
    if (campusNow.wallMs < startsWallMs + 15 * 60 * 1000) {
      throw new BookingServiceError('Rezervarea devine no-show după 15 minute de la începerea slotului.', 409);
    }

    const updated = await tx.bookings.updateMany({
      where: { id: booking.id, status: 'CONFIRMED' },
      data: { status: 'NO_SHOW' },
    });
    if (updated.count !== 1) {
      throw new BookingServiceError('Rezervarea a fost deja procesată.', 409);
    }

    await tx.penalties.create({
      data: {
        user_id: booking.user_id,
        booking_id: booking.id,
        strike_date: now,
        expires_at: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        reason: 'Lipsă check-in la recepție în primele 15 minute',
      },
    });

    const activeStrikes = await tx.penalties.count({
      where: { user_id: booking.user_id, expires_at: { gt: now } },
    });
    if (activeStrikes >= 2) {
      await tx.users.update({
        where: { id: booking.user_id },
        data: { is_suspended_until: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000) },
      });
    }

    await promoteWaitlist(tx, booking.slot_id, booking.booking_date);
    return { success: true };
  }, { maxWait: 10000, timeout: 20000 });
};
