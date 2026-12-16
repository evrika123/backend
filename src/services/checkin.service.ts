import { prisma } from '../config/db';
import { BookingServiceError, getCampusNowParts, getSlotWallMs } from './booking.service';

const CHECKIN_WINDOW_MS = 15 * 60 * 1000;

export const checkInByPin = async (pinCode: string) => {
  const booking = await prisma.bookings.findFirst({
    where: { pin_code: pinCode, status: 'CONFIRMED' },
    include: {
      users: { select: { full_name: true } },
      time_slots: {
        include: { facilities: { select: { id: true, name: true } } },
      },
    },
  });
  if (!booking) {
    throw new BookingServiceError('Cod PIN invalid sau rezervare deja validată.', 404);
  }

  const checkInAt = new Date();
  const campusNow = getCampusNowParts(checkInAt);
  const slotStartWallMs = getSlotWallMs(booking.booking_date, booking.time_slots.start_time);
  if (campusNow.wallMs < slotStartWallMs - CHECKIN_WINDOW_MS) {
    throw new BookingServiceError(
      'Check-in-ul este disponibil doar cu cel mult 15 minute înainte de începerea slotului.',
      409,
    );
  }
  if (campusNow.wallMs > slotStartWallMs + CHECKIN_WINDOW_MS) {
    throw new BookingServiceError(
      'Fereastra de check-in (15 minute de la începerea slotului) a expirat.',
      409,
    );
  }

  const updated = await prisma.bookings.updateMany({
    where: { id: booking.id, status: 'CONFIRMED' },
    data: { status: 'CHECKED_IN', check_in_at: checkInAt },
  });
  if (updated.count !== 1) {
    throw new BookingServiceError('Rezervarea a fost deja procesată.', 409);
  }

  return {
    ...booking,
    status: 'CHECKED_IN',
    check_in_at: checkInAt,
  };
};
