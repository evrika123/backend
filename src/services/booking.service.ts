import { randomInt } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/db';
import { AuthenticatedUser } from '../middleware/auth.middleware';

const ACTIVE_BOOKING_STATUSES = ['CONFIRMED', 'CHECKED_IN'];

export class BookingServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
  }
}

export const parseBookingDate = (value: unknown): Date => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BookingServiceError('Data trebuie să fie în formatul YYYY-MM-DD.', 400);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BookingServiceError('Data rezervării nu este validă.', 400);
  }
  return date;
};

const parseHour = (value: unknown): Date => {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new BookingServiceError('Ora trebuie să fie în formatul HH:mm.', 400);
  }
  return new Date(`1970-01-01T${value}:00.000Z`);
};

export const lockRecurringSlot = async (
  tx: Prisma.TransactionClient,
  slotId: string,
): Promise<void> => {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`slot:${slotId}`}))`;
};

export const lockBookingSlot = async (
  tx: Prisma.TransactionClient,
  slotId: string,
  bookingDate: Date,
): Promise<void> => {
  await lockRecurringSlot(tx, slotId);
  const key = `${slotId}:${bookingDate.toISOString().slice(0, 10)}`;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
};

const createUniquePin = async (tx: Prisma.TransactionClient): Promise<string> => {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('campus-booking-pin-generation'))`;
  for (let attempt = 0; attempt < 9000; attempt += 1) {
    const pin = String(randomInt(1000, 10000));
    const exists = await tx.bookings.findFirst({ where: { pin_code: pin }, select: { id: true } });
    if (!exists) return pin;
  }
  throw new BookingServiceError('Nu se poate genera un PIN disponibil.', 500);
};

const isUserEligibleForPromotion = async (
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
): Promise<boolean> => {
  const user = await tx.users.findUnique({
    where: { id: userId },
    select: { is_suspended_until: true },
  });
  if (!user || (user.is_suspended_until && user.is_suspended_until > now)) return false;
  const [activeBookings, activePenalties] = await Promise.all([
    tx.bookings.count({
      where: { user_id: userId, status: { in: ACTIVE_BOOKING_STATUSES } },
    }),
    tx.penalties.count({
      where: { user_id: userId, expires_at: { gt: now } },
    }),
  ]);
  return activeBookings < 2 && activePenalties < 2;
};

export const promoteWaitlist = async (
  tx: Prisma.TransactionClient,
  slotId: string,
  bookingDate: Date,
): Promise<void> => {
  const slot = await tx.time_slots.findUnique({
    where: { id: slotId },
    include: { facilities: true },
  });
  if (!slot) return;

  const capacity = slot.facilities.isExclusive ? 1 : slot.facilities.maxCapacity;
  while (true) {
    const occupied = await tx.bookings.count({
      where: {
        slot_id: slotId,
        booking_date: bookingDate,
        status: { in: ACTIVE_BOOKING_STATUSES },
      },
    });
    if (occupied >= capacity) return;

    const next = await tx.waitlist_entries.findFirst({
      where: { slot_id: slotId, booking_date: bookingDate, status: 'WAITING' },
      orderBy: [{ position: 'asc' }, { created_at: 'asc' }],
    });
    if (!next) return;

    const now = new Date();
    if (!(await isUserEligibleForPromotion(tx, next.user_id, now))) {
      await tx.waitlist_entries.update({
        where: { id: next.id },
        data: { status: 'EXPIRED' },
      });
      continue;
    }

    try {
      const pin = await createUniquePin(tx);
      const priorBooking = await tx.bookings.findUnique({
        where: {
          user_id_slot_id_booking_date: {
            user_id: next.user_id,
            slot_id: slotId,
            booking_date: bookingDate,
          },
        },
      });
      if (priorBooking && !['CANCELLED_STUDENT', 'CANCELLED_ADMIN'].includes(priorBooking.status)) {
        await tx.waitlist_entries.update({
          where: { id: next.id },
          data: { status: 'EXPIRED' },
        });
        continue;
      }
      if (priorBooking) {
        await tx.bookings.update({
          where: { id: priorBooking.id },
          data: { status: 'CONFIRMED', pin_code: pin, check_in_at: null },
        });
      } else {
        await tx.bookings.create({
          data: {
            user_id: next.user_id,
            slot_id: slotId,
            booking_date: bookingDate,
            status: 'CONFIRMED',
            pin_code: pin,
          },
        });
      }
      await tx.waitlist_entries.update({
        where: { id: next.id },
        data: { status: 'CONVERTED' },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        await tx.waitlist_entries.update({
          where: { id: next.id },
          data: { status: 'EXPIRED' },
        });
        continue;
      }
      throw error;
    }
  }
};

export const createBooking = async (
  user: AuthenticatedUser,
  input: { facilityId: unknown; dayIndex: unknown; hour: unknown; bookingDate: unknown },
) => {
  if (typeof input.facilityId !== 'string' || !input.facilityId) {
    throw new BookingServiceError('Facilitatea este obligatorie.', 400);
  }
  const facilityId = input.facilityId;
  if (!Number.isInteger(input.dayIndex) || Number(input.dayIndex) < 0 || Number(input.dayIndex) > 6) {
    throw new BookingServiceError('Ziua săptămânii nu este validă.', 400);
  }
  const bookingDate = parseBookingDate(input.bookingDate);
  const slotTime = parseHour(input.hour);
  const dayOfWeek = Number(input.dayIndex) + 1;
  const now = new Date();
  if ((bookingDate.getUTCDay() || 7) !== dayOfWeek) {
    throw new BookingServiceError('Data nu corespunde zilei săptămânii selectate.', 400);
  }
  if (bookingDate < new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`)) {
    throw new BookingServiceError('Nu se pot crea rezervări pentru o dată trecută.', 400);
  }

  return prisma.$transaction(async (tx) => {
    const slot = await tx.time_slots.findFirst({
      where: {
        facility_id: facilityId,
        day_of_week: dayOfWeek,
        start_time: slotTime,
      },
      include: { facilities: true },
    });
    if (!slot) throw new BookingServiceError('Slotul orar nu există.', 404);
    if (
      bookingDate.toISOString().slice(0, 10) === now.toISOString().slice(0, 10) &&
      slotTime.getTime() <= new Date(`1970-01-01T${now.toISOString().slice(11, 19)}Z`).getTime()
    ) {
      throw new BookingServiceError('Ora slotului a trecut deja.', 409);
    }

    await lockBookingSlot(tx, slot.id, bookingDate);
    const dbUser = await tx.users.findUnique({
      where: { id: user.id },
      select: { is_suspended_until: true },
    });
    if (!dbUser) throw new BookingServiceError('Utilizatorul nu mai există.', 401);
    if (dbUser.is_suspended_until && dbUser.is_suspended_until > now) {
      throw new BookingServiceError('Contul este suspendat temporar.', 403);
    }

    const [activePenalties, activeBookings, duplicate, block, occupied] = await Promise.all([
      tx.penalties.count({ where: { user_id: user.id, expires_at: { gt: now } } }),
      tx.bookings.count({
        where: { user_id: user.id, status: { in: ACTIVE_BOOKING_STATUSES } },
      }),
      tx.bookings.findUnique({
        where: {
          user_id_slot_id_booking_date: {
          user_id: user.id,
          slot_id: slot.id,
          booking_date: bookingDate,
          },
        },
      }),
      tx.academic_blocks.findFirst({
        where: {
          slot_id: slot.id,
          start_date: { lte: bookingDate },
          end_date: { gte: bookingDate },
        },
        select: { id: true },
      }),
      tx.bookings.count({
        where: {
          slot_id: slot.id,
          booking_date: bookingDate,
          status: { in: ACTIVE_BOOKING_STATUSES },
        },
      }),
    ]);

    if (activePenalties >= 2) throw new BookingServiceError('Ai două penalizări active.', 403);
    if (activeBookings >= 2) throw new BookingServiceError('Ai atins limita de două rezervări active.', 409);
    if (duplicate && !['CANCELLED_STUDENT', 'CANCELLED_ADMIN'].includes(duplicate.status)) {
      throw new BookingServiceError('Există deja o rezervare pentru acest slot și această dată.', 409);
    }
    if (block) throw new BookingServiceError('Slotul este blocat pentru activități didactice.', 409);

    const capacity = slot.facilities.isExclusive ? 1 : slot.facilities.maxCapacity;
    if (occupied >= capacity) throw new BookingServiceError('Slotul nu mai are locuri disponibile.', 409);

    const pin = await createUniquePin(tx);
    if (duplicate) {
      return tx.bookings.update({
        where: { id: duplicate.id },
        data: {
          status: 'CONFIRMED',
          pin_code: pin,
          check_in_at: null,
        },
        include: {
          users: { select: { full_name: true } },
          time_slots: {
            include: { facilities: { select: { id: true, name: true } } },
          },
        },
      });
    }
    return tx.bookings.create({
      data: {
        user_id: user.id,
        slot_id: slot.id,
        booking_date: bookingDate,
        status: 'CONFIRMED',
        pin_code: pin,
      },
      include: {
        users: { select: { full_name: true } },
        time_slots: {
          include: { facilities: { select: { id: true, name: true } } },
        },
      },
    });
  }, { timeout: 15000 });
};

export const joinWaitlist = async (
  user: AuthenticatedUser,
  input: { facilityId: unknown; dayIndex: unknown; hour: unknown; bookingDate: unknown },
) => {
  if (typeof input.facilityId !== 'string' || !input.facilityId) {
    throw new BookingServiceError('Facilitatea este obligatorie.', 400);
  }
  const facilityId = input.facilityId;
  if (!Number.isInteger(input.dayIndex) || Number(input.dayIndex) < 0 || Number(input.dayIndex) > 6) {
    throw new BookingServiceError('Ziua săptămânii nu este validă.', 400);
  }
  const bookingDate = parseBookingDate(input.bookingDate);
  const dayOfWeek = Number(input.dayIndex) + 1;
  const slotTime = parseHour(input.hour);
  const now = new Date();
  if ((bookingDate.getUTCDay() || 7) !== dayOfWeek) {
    throw new BookingServiceError('Data nu corespunde zilei săptămânii selectate.', 400);
  }
  if (bookingDate < new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`)) {
    throw new BookingServiceError('Nu se pot folosi date trecute.', 400);
  }

  return prisma.$transaction(async (tx) => {
    const slot = await tx.time_slots.findFirst({
      where: {
        facility_id: facilityId,
        day_of_week: dayOfWeek,
        start_time: slotTime,
      },
      include: { facilities: true },
    });
    if (!slot) throw new BookingServiceError('Slotul orar nu există.', 404);
    await lockBookingSlot(tx, slot.id, bookingDate);

    const [userRecord, block, existing, occupied, userHasBooking] = await Promise.all([
      tx.users.findUnique({
        where: { id: user.id },
        select: { is_suspended_until: true },
      }),
      tx.academic_blocks.findFirst({
        where: {
          slot_id: slot.id,
          start_date: { lte: bookingDate },
          end_date: { gte: bookingDate },
        },
        select: { id: true },
      }),
      tx.waitlist_entries.findUnique({
        where: {
          user_id_slot_id_booking_date: {
            user_id: user.id,
            slot_id: slot.id,
            booking_date: bookingDate,
          },
        },
      }),
      tx.bookings.count({
        where: {
          slot_id: slot.id,
          booking_date: bookingDate,
          status: { in: ACTIVE_BOOKING_STATUSES },
        },
      }),
      tx.bookings.findFirst({
        where: {
          user_id: user.id,
          slot_id: slot.id,
          booking_date: bookingDate,
          status: { in: ACTIVE_BOOKING_STATUSES },
        },
        select: { id: true },
      }),
    ]);
    if (!userRecord) throw new BookingServiceError('Utilizatorul nu mai există.', 401);
    if (userRecord.is_suspended_until && userRecord.is_suspended_until > now) {
      throw new BookingServiceError('Contul este suspendat temporar.', 403);
    }
    if (block) throw new BookingServiceError('Slotul este blocat pentru activități didactice.', 409);
    if (userHasBooking) throw new BookingServiceError('Ai deja o rezervare activă pentru acest slot.', 409);
    if (existing && existing.status === 'WAITING') {
      throw new BookingServiceError('Ești deja înscris pe lista de așteptare.', 409);
    }
    const capacity = slot.facilities.isExclusive ? 1 : slot.facilities.maxCapacity;
    if (occupied < capacity) {
      throw new BookingServiceError('Slotul are locuri disponibile; creează o rezervare.', 409);
    }
    if (
      bookingDate.toISOString().slice(0, 10) === now.toISOString().slice(0, 10) &&
      slotTime.getTime() <= new Date(`1970-01-01T${now.toISOString().slice(11, 19)}Z`).getTime()
    ) {
      throw new BookingServiceError('Ora slotului a trecut deja.', 409);
    }
    const last = await tx.waitlist_entries.aggregate({
      where: { slot_id: slot.id, booking_date: bookingDate },
      _max: { position: true },
    });
    if (existing) {
      return tx.waitlist_entries.update({
        where: { id: existing.id },
        data: { position: (last._max.position ?? 0) + 1, status: 'WAITING' },
      });
    }
    return tx.waitlist_entries.create({
      data: {
        user_id: user.id,
        slot_id: slot.id,
        booking_date: bookingDate,
        position: (last._max.position ?? 0) + 1,
        status: 'WAITING',
      },
    });
  });
};

export const cancelBooking = async (bookingId: string, user: AuthenticatedUser) =>
  prisma.$transaction(async (tx) => {
    let booking = await tx.bookings.findUnique({ where: { id: bookingId } });
    if (!booking) throw new BookingServiceError('Rezervarea nu există.', 404);
    if (user.role !== 'ADMIN' && booking.user_id !== user.id) {
      throw new BookingServiceError('Nu poți anula rezervarea altui utilizator.', 403);
    }
    await lockBookingSlot(tx, booking.slot_id, booking.booking_date);
    booking = await tx.bookings.findUnique({ where: { id: bookingId } });
    if (!booking || (booking.status !== 'CONFIRMED' && booking.status !== 'CHECKED_IN')) {
      throw new BookingServiceError('Rezervarea nu mai poate fi anulată.', 409);
    }
    const updated = await tx.bookings.updateMany({
      where: { id: booking.id, status: { in: ACTIVE_BOOKING_STATUSES } },
      data: { status: user.role === 'ADMIN' ? 'CANCELLED_ADMIN' : 'CANCELLED_STUDENT' },
    });
    if (updated.count !== 1) throw new BookingServiceError('Rezervarea a fost deja procesată.', 409);
    await promoteWaitlist(tx, booking.slot_id, booking.booking_date);
    return { success: true };
  });

