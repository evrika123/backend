import { Request, Response } from 'express';
import { prisma } from '../config/db';

const getDayOfWeek = (dayIndex: number): number => dayIndex + 1;

const formatHour = (date: Date): string => {
  return date.toISOString().substring(11, 16);
};

const parseSlotTime = (hour: string): Date => {
  const clean = hour.length === 5 ? `${hour}:00` : hour;
  return new Date(`1970-01-01T${clean}.000Z`);
};

// 1. GET ALL BOOKINGS
export const getBookings = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const list = await prisma.bookings.findMany({
      include: {
        users: { select: { id: true, full_name: true } },
        time_slots: {
          include: {
            facilities: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    const mapped = list.map((b) => ({
      id: b.id,
      userId: b.user_id,
      userName: b.users.full_name,
      facilityId: b.time_slots.facilities.id,
      facilityName: b.time_slots.facilities.name,
      dayIndex: b.time_slots.day_of_week - 1,
      hour: formatHour(b.time_slots.start_time),
      status: b.status,
      pinCode: b.pin_code,
      createdAt: b.created_at?.toISOString() || new Date().toISOString(),
    }));

    return res.status(200).json(mapped);
  } catch (error) {
    console.error('Eroare getBookings:', error);
    return res.status(500).json({ error: 'Eroare la preluarea rezervărilor din Supabase.' });
  }
};

// 2. GET ALL ACADEMIC BLOCKS
export const getAcademicBlocks = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const list = await prisma.academic_blocks.findMany({
      include: {
        users: { select: { full_name: true } },
        time_slots: {
          include: {
            facilities: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { start_date: 'asc' },
    });

    const mapped = list.map((ab) => ({
      id: ab.id,
      professorName: ab.users.full_name,
      facilityId: ab.time_slots.facilities.id,
      dayIndex: ab.time_slots.day_of_week - 1,
      hour: formatHour(ab.time_slots.start_time),
      courseName: ab.course_name,
      startDate: ab.start_date.toISOString().split('T')[0],
      endDate: ab.end_date.toISOString().split('T')[0],
    }));

    return res.status(200).json(mapped);
  } catch (error) {
    console.error('Eroare getAcademicBlocks:', error);
    return res.status(500).json({ error: 'Eroare la preluarea blocajelor didactice.' });
  }
};

// 3. GET ALL WAITLIST ENTRIES
export const getWaitlist = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const list = await prisma.waitlist_entries.findMany({
      include: {
        users: { select: { full_name: true } },
        time_slots: {
          include: {
            facilities: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { position: 'asc' },
    });

    const mapped = list.map((w) => ({
      id: w.id,
      userId: w.user_id,
      userName: w.users.full_name,
      facilityId: w.time_slots.facilities.id,
      facilityName: w.time_slots.facilities.name,
      dayIndex: w.time_slots.day_of_week - 1,
      hour: formatHour(w.time_slots.start_time),
      position: w.position,
      status: w.status,
    }));

    return res.status(200).json(mapped);
  } catch (error) {
    console.error('Eroare getWaitlist:', error);
    return res.status(500).json({ error: 'Eroare la preluarea listelor de așteptare.' });
  }
};

// 4. GET ALL PENALTIES
export const getPenalties = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const list = await prisma.penalties.findMany({
      orderBy: { strike_date: 'desc' },
    });

    const mapped = list.map((p) => ({
      id: p.id,
      userId: p.user_id,
      bookingId: p.booking_id,
      reason: p.reason,
      createdAt: p.strike_date?.toISOString() || new Date().toISOString(),
    }));

    return res.status(200).json(mapped);
  } catch (error) {
    console.error('Eroare getPenalties:', error);
    return res.status(500).json({ error: 'Eroare la preluarea penalizărilor.' });
  }
};

// 5. CREATE BOOKING
export const createBooking = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { userId, facilityId, dayIndex, hour } = req.body;
    if (!userId || !facilityId || dayIndex === undefined || !hour) {
      return res.status(400).json({ error: 'Date incomplete pentru rezervare.' });
    }

    const dayOfWeek = getDayOfWeek(dayIndex);
    const slotTime = parseSlotTime(hour);

    const slot = await prisma.time_slots.findFirst({
      where: {
        facility_id: facilityId,
        day_of_week: dayOfWeek,
        start_time: slotTime,
      },
    });

    if (!slot) {
      return res.status(404).json({ error: 'Slotul orar nu există.' });
    }

    const pinCode = String(Math.floor(1000 + Math.random() * 9000));
    const now = new Date();

    const newBooking = await prisma.bookings.create({
      data: {
        user_id: userId,
        slot_id: slot.id,
        booking_date: now,
        status: 'CONFIRMED',
        pin_code: pinCode,
      },
      include: {
        users: { select: { full_name: true } },
        time_slots: {
          include: {
            facilities: { select: { id: true, name: true } },
          },
        },
      },
    });

    return res.status(201).json({
      id: newBooking.id,
      userId: newBooking.user_id,
      userName: newBooking.users.full_name,
      facilityId: newBooking.time_slots.facilities.id,
      facilityName: newBooking.time_slots.facilities.name,
      dayIndex,
      hour,
      status: newBooking.status,
      pinCode: newBooking.pin_code,
      createdAt: newBooking.created_at?.toISOString() || now.toISOString(),
    });
  } catch (error) {
    console.error('Eroare createBooking:', error);
    return res.status(500).json({ error: 'Eroare la crearea rezervării.' });
  }
};

// 6. CHECK-IN PIN
export const checkInWithPin = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { pinCode } = req.body;
    if (!pinCode) return res.status(400).json({ error: 'Codul PIN este obligatoriu.' });

    const target = await prisma.bookings.findFirst({
      where: {
        pin_code: String(pinCode).trim(),
        status: 'CONFIRMED',
      },
      include: {
        users: { select: { full_name: true } },
        time_slots: {
          include: {
            facilities: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!target) {
      return res.status(404).json({ error: 'Cod PIN invalid sau rezervare deja validată.' });
    }

    const updated = await prisma.bookings.update({
      where: { id: target.id },
      data: {
        status: 'CHECKED_IN',
        check_in_at: new Date(),
      },
    });

    return res.status(200).json({
      id: updated.id,
      userId: target.user_id,
      userName: target.users.full_name,
      facilityId: target.time_slots.facilities.id,
      facilityName: target.time_slots.facilities.name,
      dayIndex: target.time_slots.day_of_week - 1,
      hour: formatHour(target.time_slots.start_time),
      status: updated.status,
      pinCode: updated.pin_code,
      createdAt: updated.created_at?.toISOString(),
    });
  } catch (error) {
    console.error('Eroare checkInWithPin:', error);
    return res.status(500).json({ error: 'Eroare la validarea PIN-ului.' });
  }
};

// 7. TRIGGER NO-SHOW
export const triggerNoShow = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { id } = req.params;
    const booking = await prisma.bookings.findUnique({ where: { id } });
    if (!booking) return res.status(404).json({ error: 'Rezervarea nu există.' });

    await prisma.bookings.update({
      where: { id },
      data: { status: 'NO_SHOW' },
    });

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    await prisma.penalties.create({
      data: {
        user_id: booking.user_id,
        booking_id: booking.id,
        reason: 'Lipsă check-in la recepție în primele 15 minute',
        strike_date: now,
        expires_at: expiresAt,
      },
    });

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Eroare triggerNoShow:', error);
    return res.status(500).json({ error: 'Eroare la marcarea no-show.' });
  }
};

// 8. CREATE ACADEMIC BLOCK
export const createAcademicBlock = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { professorId, facilityId, dayIndex, hour, courseName, startDate, endDate } = req.body;
    const dayOfWeek = getDayOfWeek(dayIndex);
    const slotTime = parseSlotTime(hour);

    const slot = await prisma.time_slots.findFirst({
      where: {
        facility_id: facilityId,
        day_of_week: dayOfWeek,
        start_time: slotTime,
      },
    });

    if (!slot) return res.status(404).json({ error: 'Slotul orar nu există.' });

    await prisma.academic_blocks.create({
      data: {
        professor_id: professorId,
        slot_id: slot.id,
        course_name: courseName,
        start_date: new Date(startDate),
        end_date: new Date(endDate),
      },
    });

    return res.status(201).json({ success: true });
  } catch (error) {
    console.error('Eroare createAcademicBlock:', error);
    return res.status(500).json({ error: 'Eroare la adăugarea blocajului didactic.' });
  }
};

// 9. DELETE ACADEMIC BLOCK
export const deleteAcademicBlock = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { id } = req.params;
    await prisma.academic_blocks.delete({ where: { id } });
    return res.status(204).send();
  } catch (error) {
    console.error('Eroare deleteAcademicBlock:', error);
    return res.status(500).json({ error: 'Eroare la ștergerea blocajului.' });
  }
};

// 10. CANCEL BOOKING
export const cancelBooking = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { id } = req.params;
    await prisma.bookings.update({
      where: { id },
      data: { status: 'CANCELLED_STUDENT' },
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Eroare cancelBooking:', error);
    return res.status(500).json({ error: 'Eroare la anularea rezervării.' });
  }
};
