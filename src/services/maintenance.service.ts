import { Prisma } from '@prisma/client';
import { prisma } from '../config/db';
import {
  BookingServiceError,
  getCampusNowParts,
  parseBookingDate,
  parseHour,
  UUID_REGEX,
} from './booking.service';

const formatTimeHm = (time: Date): string => time.toISOString().slice(11, 16);
const formatTimeHms = (time: Date): string => time.toISOString().slice(11, 19);
const formatDateIso = (date: Date): string => date.toISOString().slice(0, 10);

export const isTimeOverlapping = (
  slotStart: Date,
  slotEnd: Date,
  blockStart: Date,
  blockEnd: Date,
): boolean => formatTimeHms(slotStart) < formatTimeHms(blockEnd) && formatTimeHms(slotEnd) > formatTimeHms(blockStart);

type DbClient = Prisma.TransactionClient | typeof prisma;

export const findActiveMaintenanceForSlot = async (
  db: DbClient,
  facilityId: string,
  bookingDate: Date,
  slotStart: Date,
  slotEnd: Date,
): Promise<{ id: string; reason: string } | null> => {
  const candidates = await db.maintenance_blocks.findMany({
    where: {
      facility_id: facilityId,
      start_date: { lte: bookingDate },
      end_date: { gte: bookingDate },
    },
    select: {
      id: true,
      reason: true,
      start_time: true,
      end_time: true,
    },
    orderBy: { start_date: 'asc' },
  });

  const match = candidates.find((block) =>
    isTimeOverlapping(slotStart, slotEnd, block.start_time, block.end_time),
  );
  return match ? { id: match.id, reason: match.reason } : null;
};

export interface MaintenanceBlockDto {
  id: string;
  facilityId: string;
  facilityName: string;
  createdBy: string;
  createdByName: string;
  reason: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  createdAt: string;
}

export interface CancelledBookingInfo {
  bookingId: string;
  userId: string;
  userEmail: string;
  userName: string;
  facilityName: string;
  bookingDate: string;
  hour: string;
}

const mapMaintenanceBlock = (row: {
  id: string;
  facility_id: string;
  created_by: string;
  reason: string;
  start_date: Date;
  end_date: Date;
  start_time: Date;
  end_time: Date;
  created_at: Date;
  facilities: { name: string };
  users: { full_name: string };
}): MaintenanceBlockDto => ({
  id: row.id,
  facilityId: row.facility_id,
  facilityName: row.facilities.name,
  createdBy: row.created_by,
  createdByName: row.users.full_name,
  reason: row.reason,
  startDate: formatDateIso(row.start_date),
  endDate: formatDateIso(row.end_date),
  startTime: formatTimeHm(row.start_time),
  endTime: formatTimeHm(row.end_time),
  createdAt: row.created_at.toISOString(),
});

export const listMaintenanceBlocks = async (facilityId?: string): Promise<MaintenanceBlockDto[]> => {
  if (facilityId !== undefined && !UUID_REGEX.test(facilityId)) {
    throw new BookingServiceError('ID-ul facilității nu este valid.', 400);
  }
  const rows = await prisma.maintenance_blocks.findMany({
    where: facilityId ? { facility_id: facilityId } : undefined,
    include: {
      facilities: { select: { name: true } },
      users: { select: { full_name: true } },
    },
    orderBy: [{ start_date: 'asc' }, { start_time: 'asc' }],
  });
  return rows.map(mapMaintenanceBlock);
};

export interface CreateMaintenanceInput {
  facilityId?: unknown;
  reason?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  startTime?: unknown;
  endTime?: unknown;
}

export const createMaintenanceBlock = async (
  adminUserId: string,
  input: CreateMaintenanceInput,
): Promise<{
  block: MaintenanceBlockDto;
  cancelledBookingsCount: number;
  expiredWaitlistCount: number;
  cancelledBookings: CancelledBookingInfo[];
}> => {
  if (typeof input.facilityId !== 'string' || !UUID_REGEX.test(input.facilityId)) {
    throw new BookingServiceError('Facilitatea selectată nu este validă.', 400);
  }
  if (typeof input.reason !== 'string' || !input.reason.trim()) {
    throw new BookingServiceError('Motivul mentenanței este obligatoriu.', 400);
  }
  const reason = input.reason.trim();
  if (reason.length > 200) {
    throw new BookingServiceError('Motivul mentenanței poate avea cel mult 200 de caractere.', 400);
  }

  const startDate = parseBookingDate(input.startDate);
  const endDate = parseBookingDate(input.endDate);
  if (endDate < startDate) {
    throw new BookingServiceError('Data de sfârșit trebuie să fie cel puțin data de început.', 400);
  }

  const startTimeStr = input.startTime === undefined || input.startTime === '' ? '08:00' : input.startTime;
  const endTimeStr = input.endTime === undefined || input.endTime === '' ? '21:00' : input.endTime;
  const startTime = parseHour(startTimeStr);
  const endTime = parseHour(endTimeStr);
  if (formatTimeHms(endTime) <= formatTimeHms(startTime)) {
    throw new BookingServiceError('Ora de sfârșit trebuie să fie după ora de început.', 400);
  }

  const facilityId = input.facilityId;
  const todayCampusDate = getCampusNowParts().todayUtcDate;
  const effectiveFrom = startDate > todayCampusDate ? startDate : todayCampusDate;

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`maintenance:${facilityId}`}))`;

      const facility = await tx.facility.findUnique({
        where: { id: facilityId },
        select: { id: true, name: true },
      });
      if (!facility) {
        throw new BookingServiceError('Facilitatea sportivă nu a fost găsită.', 404);
      }

      const existingSameDates = await tx.maintenance_blocks.findMany({
        where: {
          facility_id: facilityId,
          start_date: { lte: endDate },
          end_date: { gte: startDate },
        },
        select: { id: true, start_time: true, end_time: true },
      });
      const overlapping = existingSameDates.some((row) =>
        isTimeOverlapping(row.start_time, row.end_time, startTime, endTime),
      );
      if (overlapping) {
        throw new BookingServiceError(
          'Există deja un interval de mentenanță suprapus pentru această facilitate.',
          409,
        );
      }

      const facilitySlots = await tx.time_slots.findMany({
        where: { facility_id: facilityId },
        select: { id: true, start_time: true, end_time: true },
      });
      const affectedSlotIds = facilitySlots
        .filter((slot) => isTimeOverlapping(slot.start_time, slot.end_time, startTime, endTime))
        .map((slot) => slot.id);

      let cancelledBookings: CancelledBookingInfo[] = [];
      let expiredWaitlistCount = 0;

      if (effectiveFrom <= endDate && affectedSlotIds.length > 0) {
        const toCancel = await tx.bookings.findMany({
          where: {
            slot_id: { in: affectedSlotIds },
            booking_date: { gte: effectiveFrom, lte: endDate },
            status: 'CONFIRMED',
          },
          include: {
            users: { select: { email: true, full_name: true } },
            time_slots: { select: { start_time: true } },
          },
        });

        if (toCancel.length > 0) {
          const bookingIds = toCancel.map((b) => b.id);
          await tx.bookings.updateMany({
            where: { id: { in: bookingIds }, status: 'CONFIRMED' },
            data: { status: 'CANCELLED_ADMIN' },
          });
          cancelledBookings = toCancel.map((b) => ({
            bookingId: b.id,
            userId: b.user_id,
            userEmail: b.users.email,
            userName: b.users.full_name,
            facilityName: facility.name,
            bookingDate: formatDateIso(b.booking_date),
            hour: formatTimeHm(b.time_slots.start_time),
          }));
        }

        const expired = await tx.waitlist_entries.updateMany({
          where: {
            slot_id: { in: affectedSlotIds },
            booking_date: { gte: effectiveFrom, lte: endDate },
            status: 'WAITING',
          },
          data: { status: 'EXPIRED' },
        });
        expiredWaitlistCount = expired.count;
      }

      const created = await tx.maintenance_blocks.create({
        data: {
          facility_id: facilityId,
          created_by: adminUserId,
          reason,
          start_date: startDate,
          end_date: endDate,
          start_time: startTime,
          end_time: endTime,
        },
        include: {
          facilities: { select: { name: true } },
          users: { select: { full_name: true } },
        },
      });

      return {
        block: mapMaintenanceBlock(created),
        cancelledBookingsCount: cancelledBookings.length,
        expiredWaitlistCount,
        cancelledBookings,
      };
    },
    { maxWait: 10000, timeout: 20000 },
  );
};

export const deleteMaintenanceBlock = async (id: string): Promise<void> => {
  if (!UUID_REGEX.test(id)) {
    throw new BookingServiceError('ID-ul blocajului de mentenanță nu este valid.', 400);
  }
  const existing = await prisma.maintenance_blocks.findUnique({ where: { id } });
  if (!existing) {
    throw new BookingServiceError('Blocajul de mentenanță nu există.', 404);
  }
  await prisma.maintenance_blocks.delete({ where: { id } });
};
