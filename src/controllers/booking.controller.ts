import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import { prisma } from '../config/db';
import {
  BookingServiceError,
  cancelBooking,
  createBooking,
  getCampusNowParts,
  joinWaitlist,
  leaveWaitlist,
  lockRecurringSlot,
  parseBookingDate,
  UUID_REGEX,
} from '../services/booking.service';
import { checkInByPin, parseQrCheckInPayload } from '../services/checkin.service';
import {
  notifyBookingCancelled,
  notifyBookingConfirmed,
  notifyWaitlistPromotion,
} from '../services/notification.service';
import { markNoShow } from '../services/penalty.service';

const formatHour = (time: Date): string => time.toISOString().slice(11, 16);
const formatDate = (date: Date): string => date.toISOString().slice(0, 10);

const sendError = (res: Response, error: unknown, context: string): Response => {
  if (error instanceof BookingServiceError) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Există deja o rezervare pentru acest interval.' });
    }
    if (error.code === 'P2023') {
      return res.status(400).json({ error: 'Identificatorul furnizat nu este valid.' });
    }
  }
  console.error(`${context}:`, error);
  return res.status(500).json({ error: 'A apărut o eroare internă.' });
};

const mapBooking = (booking: {
  id: string;
  user_id: string;
  booking_date: Date;
  status: string;
  pin_code: string;
  check_in_at: Date | null;
  created_at: Date | null;
  users: { full_name: string };
  time_slots: {
    day_of_week: number;
    start_time: Date;
    facilities: { id: string; name: string };
  };
}) => ({
  id: booking.id,
  userId: booking.user_id,
  userName: booking.users.full_name,
  facilityId: booking.time_slots.facilities.id,
  facilityName: booking.time_slots.facilities.name,
  dayIndex: booking.time_slots.day_of_week - 1,
  hour: formatHour(booking.time_slots.start_time),
  bookingDate: formatDate(booking.booking_date),
  status: booking.status,
  pinCode: booking.pin_code,
  qrPayload: booking.status === 'CONFIRMED' ? `CSB-USV:${booking.id}:${booking.pin_code}` : null,
  checkInAt: booking.check_in_at?.toISOString() ?? null,
  createdAt: booking.created_at?.toISOString() ?? null,
});

export const getBookings = async (req: Request, res: Response): Promise<Response> => {
  try {
    const userId = req.user?.role === 'ADMIN' ? undefined : req.user?.id;
    const list = await prisma.bookings.findMany({
      where: userId ? { user_id: userId } : undefined,
      include: {
        users: { select: { full_name: true } },
        time_slots: {
          include: { facilities: { select: { id: true, name: true } } },
        },
      },
      orderBy: [{ booking_date: 'desc' }, { created_at: 'desc' }],
    });
    return res.status(200).json(list.map(mapBooking));
  } catch (error) {
    return sendError(res, error, 'Eroare getBookings');
  }
};

export const getAcademicBlocks = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const list = await prisma.academic_blocks.findMany({
      include: {
        users: { select: { full_name: true } },
        time_slots: {
          include: { facilities: { select: { id: true, name: true } } },
        },
      },
      orderBy: { start_date: 'asc' },
    });
    return res.status(200).json(list.map((block) => ({
      id: block.id,
      professorId: block.professor_id,
      professorName: block.users.full_name,
      facilityId: block.time_slots.facilities.id,
      facilityName: block.time_slots.facilities.name,
      dayIndex: block.time_slots.day_of_week - 1,
      hour: formatHour(block.time_slots.start_time),
      courseName: block.course_name,
      startDate: formatDate(block.start_date),
      endDate: formatDate(block.end_date),
    })));
  } catch (error) {
    return sendError(res, error, 'Eroare getAcademicBlocks');
  }
};

export const getWaitlist = async (req: Request, res: Response): Promise<Response> => {
  try {
    const list = await prisma.waitlist_entries.findMany({
      where: req.user?.role === 'ADMIN' ? undefined : { user_id: req.user?.id },
      include: {
        users: { select: { full_name: true } },
        time_slots: {
          include: { facilities: { select: { id: true, name: true } } },
        },
      },
      orderBy: [{ booking_date: 'asc' }, { position: 'asc' }],
    });
    return res.status(200).json(list.map((entry) => ({
      id: entry.id,
      userId: entry.user_id,
      userName: entry.users.full_name,
      facilityId: entry.time_slots.facilities.id,
      facilityName: entry.time_slots.facilities.name,
      dayIndex: entry.time_slots.day_of_week - 1,
      hour: formatHour(entry.time_slots.start_time),
      bookingDate: formatDate(entry.booking_date),
      position: entry.position,
      status: entry.status,
    })));
  } catch (error) {
    return sendError(res, error, 'Eroare getWaitlist');
  }
};

export const getPenalties = async (req: Request, res: Response): Promise<Response> => {
  try {
    const list = await prisma.penalties.findMany({
      where: {
        expires_at: { gt: new Date() },
        ...(req.user?.role === 'ADMIN' ? {} : { user_id: req.user?.id }),
      },
      orderBy: { strike_date: 'desc' },
    });
    return res.status(200).json(list.map((penalty) => ({
      id: penalty.id,
      userId: penalty.user_id,
      bookingId: penalty.booking_id,
      reason: penalty.reason,
      createdAt: penalty.strike_date?.toISOString() ?? null,
      expiresAt: penalty.expires_at.toISOString(),
    })));
  } catch (error) {
    return sendError(res, error, 'Eroare getPenalties');
  }
};

export const createBookingController = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    const input = req.body as {
      facilityId: unknown;
      dayIndex: unknown;
      hour: unknown;
      bookingDate: unknown;
    };
    const booking = await createBooking(req.user, input);
    await notifyBookingConfirmed({
      userId: booking.user_id,
      recipientEmail: req.user.email,
      bookingId: booking.id,
      facilityName: booking.time_slots.facilities.name,
      bookingDate: formatDate(booking.booking_date),
      hour: formatHour(booking.time_slots.start_time),
      pinCode: booking.pin_code,
    });
    return res.status(201).json(mapBooking(booking));
  } catch (error) {
    return sendError(res, error, 'Eroare createBooking');
  }
};

export const joinWaitlistController = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    const input = req.body as {
      facilityId: unknown;
      dayIndex: unknown;
      hour: unknown;
      bookingDate: unknown;
    };
    const entry = await joinWaitlist(req.user, input);
    return res.status(201).json({ id: entry.id, position: entry.position, status: entry.status });
  } catch (error) {
    return sendError(res, error, 'Eroare joinWaitlist');
  }
};

export const leaveWaitlistController = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    await leaveWaitlist(req.params.id, req.user);
    return res.status(204).send();
  } catch (error) {
    return sendError(res, error, 'Eroare leaveWaitlist');
  }
};

export const checkInWithPin = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { pinCode, qrPayload } = req.body as { pinCode?: unknown; qrPayload?: unknown };
    if (qrPayload !== undefined) {
      if (typeof qrPayload !== 'string' || !qrPayload.trim()) {
        return res.status(400).json({ error: 'Codul QR nu are un format valid (CSB-USV:<id>:<PIN>).' });
      }
      const parsed = parseQrCheckInPayload(qrPayload);
      if (!parsed) {
        return res.status(400).json({ error: 'Codul QR nu are un format valid (CSB-USV:<id>:<PIN>).' });
      }
      return res.status(200).json(mapBooking(await checkInByPin(parsed.pinCode, parsed.bookingId)));
    }
    if (typeof pinCode !== 'string' || !/^\d{4}$/.test(pinCode)) {
      return res.status(400).json({ error: 'Codul PIN trebuie să conțină exact patru cifre.' });
    }
    return res.status(200).json(mapBooking(await checkInByPin(pinCode)));
  } catch (error) {
    return sendError(res, error, 'Eroare checkInWithPin');
  }
};

export const triggerNoShow = async (req: Request, res: Response): Promise<Response> => {
  try {
    await markNoShow(req.params.id);
    return res.status(200).json({ success: true });
  } catch (error) {
    return sendError(res, error, 'Eroare triggerNoShow');
  }
};

export const createAcademicBlock = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    const user = req.user;
    const { facilityId, dayIndex, hour, courseName, startDate, endDate } = req.body as {
      facilityId?: unknown;
      dayIndex?: unknown;
      hour?: unknown;
      courseName?: unknown;
      startDate?: unknown;
      endDate?: unknown;
    };
    if (
      typeof facilityId !== 'string' ||
      !UUID_REGEX.test(facilityId) ||
      !Number.isInteger(dayIndex) ||
      Number(dayIndex) < 0 ||
      Number(dayIndex) > 6 ||
      typeof hour !== 'string' ||
      typeof courseName !== 'string' ||
      !courseName.trim()
    ) {
      return res.status(400).json({ error: 'Date incomplete sau invalide pentru blocaj.' });
    }
    const from = parseBookingDate(startDate);
    const through = parseBookingDate(endDate);
    if (through < from) {
      return res.status(400).json({ error: 'Data de sfârșit trebuie să fie cel puțin data de început.' });
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour)) {
      return res.status(400).json({ error: 'Ora trebuie să fie în formatul HH:mm.' });
    }
    const slot = await prisma.time_slots.findFirst({
      where: {
        facility_id: facilityId,
        day_of_week: Number(dayIndex) + 1,
        start_time: new Date(`1970-01-01T${hour}:00.000Z`),
      },
    });
    if (!slot) return res.status(404).json({ error: 'Slotul orar nu există.' });

    const todayCampusDate = getCampusNowParts().todayUtcDate;
    const effectiveFrom = from > todayCampusDate ? from : todayCampusDate;

    const { block, cancelledBookings } = await prisma.$transaction(async (tx) => {
      await lockRecurringSlot(tx, slot.id);

      const overlapping = await tx.academic_blocks.findFirst({
        where: {
          slot_id: slot.id,
          start_date: { lte: through },
          end_date: { gte: from },
        },
        select: { id: true },
      });
      if (overlapping) {
        throw new BookingServiceError('Există deja un blocaj didactic pentru acest interval în perioada selectată.', 409);
      }

      let affected: Array<{
        bookingId: string;
        userId: string;
        userEmail: string;
        facilityName: string;
        bookingDate: string;
        hour: string;
      }> = [];

      if (effectiveFrom <= through) {
        const toCancel = await tx.bookings.findMany({
          where: {
            slot_id: slot.id,
            booking_date: { gte: effectiveFrom, lte: through },
            status: 'CONFIRMED',
          },
          include: {
            users: { select: { email: true } },
            time_slots: { include: { facilities: { select: { name: true } } } },
          },
        });
        if (toCancel.length > 0) {
          await tx.bookings.updateMany({
            where: { id: { in: toCancel.map((b) => b.id) }, status: 'CONFIRMED' },
            data: { status: 'CANCELLED_ADMIN' },
          });
          affected = toCancel.map((b) => ({
            bookingId: b.id,
            userId: b.user_id,
            userEmail: b.users.email,
            facilityName: b.time_slots.facilities.name,
            bookingDate: formatDate(b.booking_date),
            hour: formatHour(b.time_slots.start_time),
          }));
        }
        await tx.waitlist_entries.updateMany({
          where: {
            slot_id: slot.id,
            booking_date: { gte: effectiveFrom, lte: through },
            status: 'WAITING',
          },
          data: { status: 'EXPIRED' },
        });
      }

      const createdBlock = await tx.academic_blocks.create({
        data: {
          professor_id: user.id,
          slot_id: slot.id,
          course_name: courseName.trim(),
          start_date: from,
          end_date: through,
        },
      });
      return { block: createdBlock, cancelledBookings: affected };
    }, { maxWait: 10000, timeout: 20000 });

    if (cancelledBookings.length > 0) {
      const reason = `blocaj didactic: ${courseName.trim()}`;
      await Promise.all(
        cancelledBookings.map((item) =>
          notifyBookingCancelled({
            userId: item.userId,
            recipientEmail: item.userEmail,
            bookingId: item.bookingId,
            facilityName: item.facilityName,
            bookingDate: item.bookingDate,
            hour: item.hour,
            reason,
          }),
        ),
      );
    }
    return res.status(201).json({ id: block.id });
  } catch (error) {
    return sendError(res, error, 'Eroare createAcademicBlock');
  }
};

export const deleteAcademicBlock = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!UUID_REGEX.test(req.params.id)) {
      return res.status(400).json({ error: 'ID-ul blocajului nu este valid.' });
    }
    const existing = await prisma.academic_blocks.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Blocajul didactic nu există.' });
    if (req.user?.role !== 'ADMIN' && existing.professor_id !== req.user?.id) {
      return res.status(403).json({ error: 'Poți șterge doar propriile blocaje didactice.' });
    }
    await prisma.$transaction(async (tx) => {
      await lockRecurringSlot(tx, existing.slot_id);
      await tx.academic_blocks.delete({ where: { id: existing.id } });
    }, { maxWait: 10000, timeout: 20000 });
    return res.status(204).send();
  } catch (error) {
    return sendError(res, error, 'Eroare deleteAcademicBlock');
  }
};

export const cancelBookingController = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Autentificare necesară.' });
    const result = await cancelBooking(req.params.id, req.user);
    await notifyBookingCancelled({
      userId: result.booking.userId,
      recipientEmail: result.booking.userEmail,
      bookingId: result.booking.id,
      facilityName: result.booking.facilityName,
      bookingDate: result.booking.bookingDate,
      hour: result.booking.hour,
      reason: result.cancelledByRole === 'ADMIN' ? 'anulată de administrator' : 'anulată de tine',
    });
    if (result.promoted.length > 0) {
      await Promise.all(
        result.promoted.map((item) =>
          notifyWaitlistPromotion({
            userId: item.userId,
            recipientEmail: item.userEmail,
            bookingId: item.bookingId,
            facilityName: item.facilityName,
            bookingDate: item.bookingDate,
            hour: item.hour,
            pinCode: item.pinCode,
          }),
        ),
      );
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    return sendError(res, error, 'Eroare cancelBooking');
  }
};
