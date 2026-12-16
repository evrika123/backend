import { prisma } from '../config/db';
import { BookingServiceError, getCampusNowParts, getSlotWallMs } from './booking.service';

export const CHECKIN_WINDOW_MS = 15 * 60 * 1000;
const QR_PAYLOAD_REGEX =
  /^CSB-USV:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(\d{4})$/i;

export const parseQrCheckInPayload = (
  payload: string,
): { bookingId: string; pinCode: string } | null => {
  const match = QR_PAYLOAD_REGEX.exec(payload.trim());
  if (!match) return null;
  return { bookingId: match[1].toLowerCase(), pinCode: match[2] };
};

export const evaluateCheckInWindow = (
  slotStartWallMs: number,
  nowWallMs: number,
): 'OK' | 'TOO_EARLY' | 'EXPIRED' => {
  if (nowWallMs < slotStartWallMs - CHECKIN_WINDOW_MS) return 'TOO_EARLY';
  if (nowWallMs > slotStartWallMs + CHECKIN_WINDOW_MS) return 'EXPIRED';
  return 'OK';
};

export const checkInByPin = async (pinCode: string, expectedBookingId?: string) => {
  const booking = await prisma.bookings.findFirst({
    where: {
      pin_code: pinCode,
      status: 'CONFIRMED',
      ...(expectedBookingId ? { id: expectedBookingId } : {}),
    },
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
  const windowState = evaluateCheckInWindow(slotStartWallMs, campusNow.wallMs);
  if (windowState === 'TOO_EARLY') {
    throw new BookingServiceError(
      'Check-in-ul este disponibil doar cu cel mult 15 minute înainte de începerea slotului.',
      409,
    );
  }
  if (windowState === 'EXPIRED') {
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
