import { prisma } from '../config/db';
import {
  BookingServiceError,
  getCampusNowParts,
  getSlotWallMs,
  lockBookingSlot,
  PromotedWaitlistInfo,
  promoteWaitlist,
  UUID_REGEX,
} from './booking.service';
import { notifyNoShowPenalty, notifyWaitlistPromotion } from './notification.service';

export const markNoShow = async (
  bookingId: string,
): Promise<{ success: true; promoted: PromotedWaitlistInfo[] }> => {
  if (!UUID_REGEX.test(bookingId)) {
    throw new BookingServiceError('ID-ul rezervării nu este valid.', 400);
  }
  const outcome = await prisma.$transaction(async (tx) => {
    const initial = await tx.bookings.findUnique({ where: { id: bookingId } });
    if (!initial) throw new BookingServiceError('Rezervarea nu există.', 404);

    await lockBookingSlot(tx, initial.slot_id, initial.booking_date);

    const booking = await tx.bookings.findUnique({
      where: { id: bookingId },
      include: {
        users: { select: { email: true } },
        time_slots: { include: { facilities: { select: { name: true } } } },
      },
    });
    if (!booking || booking.status !== 'CONFIRMED') {
      throw new BookingServiceError('Rezervarea nu este în așteptarea check-in-ului.', 409);
    }

    const now = new Date();
    const campusNow = getCampusNowParts(now);
    const startsWallMs = getSlotWallMs(booking.booking_date, booking.time_slots.start_time);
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
    let suspendedUntil: Date | null = null;
    if (activeStrikes >= 2) {
      suspendedUntil = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
      await tx.users.update({
        where: { id: booking.user_id },
        data: { is_suspended_until: suspendedUntil },
      });
    }

    const promoted = await promoteWaitlist(tx, booking.slot_id, booking.booking_date);
    return {
      userId: booking.user_id,
      userEmail: booking.users.email,
      bookingId: booking.id,
      facilityName: booking.time_slots.facilities.name,
      bookingDate: booking.booking_date.toISOString().slice(0, 10),
      hour: booking.time_slots.start_time.toISOString().slice(11, 16),
      activeStrikes,
      suspendedUntil,
      promoted,
    };
  }, { maxWait: 10000, timeout: 20000 });

  await notifyNoShowPenalty({
    userId: outcome.userId,
    recipientEmail: outcome.userEmail,
    bookingId: outcome.bookingId,
    facilityName: outcome.facilityName,
    bookingDate: outcome.bookingDate,
    hour: outcome.hour,
    activeStrikes: outcome.activeStrikes,
    suspendedUntil: outcome.suspendedUntil,
  });
  if (outcome.promoted.length > 0) {
    await Promise.all(
      outcome.promoted.map((item) =>
        notifyWaitlistPromotion({ ...item, recipientEmail: item.userEmail }),
      ),
    );
  }
  return { success: true, promoted: outcome.promoted };
};
