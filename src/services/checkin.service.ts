import { prisma } from '../config/db';
import { BookingServiceError } from './booking.service';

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
