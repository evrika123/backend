import { Request, Response } from 'express';
import { prisma } from '../config/db';
import {
    BookingServiceError,
    getCampusNowParts,
    getSlotWallMs,
    parseBookingDate,
    UUID_REGEX,
} from '../services/booking.service';
import { isTimeOverlapping } from '../services/maintenance.service';

const DEFAULT_SLOT_HOURS = Array.from({ length: 13 }, (_, index) => 8 + index);

const buildDefaultSlotsForFacility = (facilityId: string) => {
    const rows: { facility_id: string; day_of_week: number; start_time: Date; end_time: Date }[] = [];
    for (let dayOfWeek = 1; dayOfWeek <= 7; dayOfWeek += 1) {
        for (const hour of DEFAULT_SLOT_HOURS) {
            const start = String(hour).padStart(2, '0');
            const end = String(hour + 1).padStart(2, '0');
            rows.push({
                facility_id: facilityId,
                day_of_week: dayOfWeek,
                start_time: new Date(`1970-01-01T${start}:00:00.000Z`),
                end_time: new Date(`1970-01-01T${end}:00:00.000Z`),
            });
        }
    }
    return rows;
};

interface DateQueryEntry {
    dateStr: string;
    dateObj: Date;
    dayOfWeek: number;
}

const buildSlotsForDates = async (
    facility: { id: string; maxCapacity: number; isExclusive: boolean },
    dates: DateQueryEntry[],
) => {
    if (dates.length === 0) return [];

    const dayOfWeeks = [...new Set(dates.map((d) => d.dayOfWeek))];
    const slots = await prisma.time_slots.findMany({
        where: { facility_id: facility.id, day_of_week: { in: dayOfWeeks } },
        orderBy: { start_time: 'asc' },
    });
    if (slots.length === 0) return [];

    const slotIds = slots.map((s) => s.id);
    const dateObjs = dates.map((d) => d.dateObj);
    const minDate = dateObjs.reduce((min, d) => (d < min ? d : min), dateObjs[0]);
    const maxDate = dateObjs.reduce((max, d) => (d > max ? d : max), dateObjs[0]);

    const [bookingCounts, blocks, waitlistCounts, maintenanceBlocks] = await Promise.all([
        prisma.bookings.groupBy({
            by: ['slot_id', 'booking_date'],
            where: {
                slot_id: { in: slotIds },
                booking_date: { in: dateObjs },
                status: { in: ['CONFIRMED', 'CHECKED_IN'] },
            },
            _count: { _all: true },
        }),
        prisma.academic_blocks.findMany({
            where: {
                slot_id: { in: slotIds },
                start_date: { lte: maxDate },
                end_date: { gte: minDate },
            },
            select: {
                id: true,
                slot_id: true,
                course_name: true,
                start_date: true,
                end_date: true,
            },
            orderBy: { start_date: 'asc' },
        }),
        prisma.waitlist_entries.groupBy({
            by: ['slot_id', 'booking_date'],
            where: {
                slot_id: { in: slotIds },
                booking_date: { in: dateObjs },
                status: 'WAITING',
            },
            _count: { _all: true },
        }),
        prisma.maintenance_blocks.findMany({
            where: {
                facility_id: facility.id,
                start_date: { lte: maxDate },
                end_date: { gte: minDate },
            },
            select: {
                id: true,
                reason: true,
                start_date: true,
                end_date: true,
                start_time: true,
                end_time: true,
            },
            orderBy: { start_date: 'asc' },
        }),
    ]);

    const bookedMap = new Map<string, number>();
    for (const row of bookingCounts) {
        bookedMap.set(`${row.slot_id}|${row.booking_date.toISOString().slice(0, 10)}`, row._count._all);
    }

    const waitlistMap = new Map<string, number>();
    for (const row of waitlistCounts) {
        waitlistMap.set(`${row.slot_id}|${row.booking_date.toISOString().slice(0, 10)}`, row._count._all);
    }

    const campusNow = getCampusNowParts();
    const capacity = facility.isExclusive ? 1 : facility.maxCapacity;

    return dates.flatMap(({ dateStr, dateObj, dayOfWeek }) =>
        slots
            .filter((slot) => slot.day_of_week === dayOfWeek)
            .map((slot) => {
                const key = `${slot.id}|${dateStr}`;
                const bookedCount = bookedMap.get(key) ?? 0;
                const waitlistCount = waitlistMap.get(key) ?? 0;
                const block = blocks.find(
                    (b) => b.slot_id === slot.id && b.start_date <= dateObj && b.end_date >= dateObj,
                );
                const maintenance = maintenanceBlocks.find(
                    (m) =>
                        m.start_date <= dateObj &&
                        m.end_date >= dateObj &&
                        isTimeOverlapping(slot.start_time, slot.end_time, m.start_time, m.end_time),
                );
                const isPast = getSlotWallMs(dateObj, slot.start_time) <= campusNow.wallMs;
                const remaining = Math.max(0, capacity - bookedCount);
                const status = maintenance
                    ? 'MAINTENANCE'
                    : block
                        ? 'DIDACTIC_BLOCKED'
                        : isPast
                            ? 'PAST'
                            : remaining > 0
                                ? 'AVAILABLE'
                                : 'OCCUPIED';

                return {
                    id: slot.id,
                    dayIndex: slot.day_of_week - 1,
                    startTime: slot.start_time.toISOString().slice(11, 16),
                    endTime: slot.end_time.toISOString().slice(11, 16),
                    bookingDate: dateStr,
                    capacity,
                    bookedCount,
                    waitlistCount,
                    remaining: maintenance || block || isPast ? 0 : remaining,
                    status,
                    academicBlock: block ? { id: block.id, courseName: block.course_name } : null,
                    maintenanceBlock: maintenance ? { id: maintenance.id, reason: maintenance.reason } : null,
                };
            }),
    );
};

// 1. READ ALL - Preluarea tuturor facilităților
export const getFacilities = async (_req: Request, res: Response): Promise<Response> => {
    try {
        const facilities = await prisma.facility.findMany({
            orderBy: { createdAt: 'desc' },
        });
        return res.status(200).json(facilities);
    } catch (error) {
        console.error('Eroare getFacilities:', error);
        return res.status(500).json({ error: 'Eroare internă la preluarea facilităților' });
    }
};

// 2. READ ONE - Preluarea unei facilități după UUID
export const getFacilityById = async (req: Request, res: Response): Promise<Response> => {
    try {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            return res.status(400).json({ error: 'ID-ul facilității nu este valid.' });
        }
        const facility = await prisma.facility.findUnique({
            where: { id },
        });

        if (!facility) {
            return res.status(404).json({ error: 'Facilitatea sportivă nu a fost găsită' });
        }

        return res.status(200).json(facility);
    } catch (error) {
        console.error('Eroare getFacilityById:', error);
        return res.status(500).json({ error: 'Eroare internă la identificarea facilității' });
    }
};

export const getFacilitySlots = async (req: Request, res: Response): Promise<Response> => {
    try {
        if (!UUID_REGEX.test(req.params.id)) {
            return res.status(400).json({ error: 'ID-ul facilității nu este valid.' });
        }
        const facility = await prisma.facility.findUnique({
            where: { id: req.params.id },
        });
        if (!facility) {
            return res.status(404).json({ error: 'Facilitatea sportivă nu a fost găsită.' });
        }

        const requestedDate = req.query.date;
        if (requestedDate !== undefined && typeof requestedDate !== 'string') {
            return res.status(400).json({ error: 'Parametrul date trebuie să fie o singură dată YYYY-MM-DD.' });
        }
        const dateString = typeof requestedDate === 'string'
            ? requestedDate
            : getCampusNowParts().dateStr;
        const bookingDate = parseBookingDate(dateString);
        const dayOfWeek = bookingDate.getUTCDay() || 7;

        const result = await buildSlotsForDates(facility, [
            { dateStr: dateString, dateObj: bookingDate, dayOfWeek },
        ]);
        return res.status(200).json(result);
    } catch (error) {
        if (error instanceof BookingServiceError) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error('Eroare getFacilitySlots:', error);
        return res.status(500).json({ error: 'Eroare la preluarea disponibilității sloturilor.' });
    }
};

export const getFacilityWeeklySlots = async (req: Request, res: Response): Promise<Response> => {
    try {
        if (!UUID_REGEX.test(req.params.id)) {
            return res.status(400).json({ error: 'ID-ul facilității nu este valid.' });
        }
        const facility = await prisma.facility.findUnique({
            where: { id: req.params.id },
        });
        if (!facility) {
            return res.status(404).json({ error: 'Facilitatea sportivă nu a fost găsită.' });
        }

        const datesParam = req.query.dates;
        if (typeof datesParam !== 'string' || !datesParam.trim()) {
            return res.status(400).json({ error: 'Parametrul dates (YYYY-MM-DD separate prin virgulă) este obligatoriu.' });
        }

        const rawDates = [...new Set(datesParam.split(',').map((d) => d.trim()).filter(Boolean))];
        if (rawDates.length === 0 || rawDates.length > 7) {
            return res.status(400).json({ error: 'Se pot solicita între 1 și 7 zile.' });
        }

        const entries: DateQueryEntry[] = rawDates.map((dateStr) => {
            const dateObj = parseBookingDate(dateStr);
            return {
                dateStr,
                dateObj,
                dayOfWeek: dateObj.getUTCDay() || 7,
            };
        });

        const result = await buildSlotsForDates(facility, entries);
        return res.status(200).json(result);
    } catch (error) {
        if (error instanceof BookingServiceError) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error('Eroare getFacilityWeeklySlots:', error);
        return res.status(500).json({ error: 'Eroare la preluarea orarului săptămânal.' });
    }
};

// 3. CREATE - Înregistrarea unei facilități noi (cu generarea implicită a sloturilor orare 08:00-21:00)
export const createFacility = async (req: Request, res: Response): Promise<Response> => {
    try {
        const body = req.body as {
            name?: unknown;
            type?: unknown;
            maxCapacity?: unknown;
            isExclusive?: unknown;
        };
        const { name, type, maxCapacity, isExclusive } = body;

        if (typeof name !== 'string' || !name.trim() || typeof type !== 'string') {
            return res.status(400).json({ error: 'Câmpurile "name" și "type" sunt obligatorii' });
        }

        const validTypes = ['FOOTBALL', 'TENNIS', 'POOL', 'FITNESS'];
        if (!validTypes.includes(type)) {
            return res.status(400).json({ error: 'Tip invalid. Valori permise: FOOTBALL, TENNIS, POOL, FITNESS' });
        }
        if (
            maxCapacity !== undefined &&
            (typeof maxCapacity !== 'number' || !Number.isInteger(maxCapacity) || maxCapacity < 1)
        ) {
            return res.status(400).json({ error: 'Capacitatea trebuie să fie un număr întreg pozitiv.' });
        }
        if (isExclusive !== undefined && typeof isExclusive !== 'boolean') {
            return res.status(400).json({ error: 'isExclusive trebuie să fie boolean.' });
        }

        const newFacility = await prisma.$transaction(async (tx) => {
            const created = await tx.facility.create({
                data: {
                    name: name.trim(),
                    type,
                    maxCapacity: maxCapacity !== undefined ? maxCapacity : 1,
                    isExclusive: isExclusive !== undefined ? isExclusive : true,
                },
            });

            await tx.time_slots.createMany({
                data: buildDefaultSlotsForFacility(created.id),
                skipDuplicates: true,
            });

            return created;
        }, { maxWait: 10000, timeout: 20000 });

        return res.status(201).json(newFacility);
    } catch (error) {
        console.error('Eroare createFacility:', error);
        return res.status(500).json({ error: 'Eroare internă la crearea facilității' });
    }
};

// 4. UPDATE - Actualizarea proprietăților unei facilități
export const updateFacility = async (req: Request, res: Response): Promise<Response> => {
    try {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            return res.status(400).json({ error: 'ID-ul facilității nu este valid.' });
        }
        const body = req.body as {
            name?: unknown;
            type?: unknown;
            maxCapacity?: unknown;
            isExclusive?: unknown;
        };
        const { name, type, maxCapacity, isExclusive } = body;

        // Verificare existență
        const existing = await prisma.facility.findUnique({ where: { id } });
        if (!existing) {
            return res.status(404).json({ error: 'Facilitatea ce trebuie actualizată nu există' });
        }

        if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
            return res.status(400).json({ error: 'Denumirea facilității nu poate fi goală.' });
        }
        const validTypes = ['FOOTBALL', 'TENNIS', 'POOL', 'FITNESS'];
        if (type !== undefined && (typeof type !== 'string' || !validTypes.includes(type))) {
            return res.status(400).json({ error: 'Tipul facilității nu este valid.' });
        }
        if (
            maxCapacity !== undefined &&
            (typeof maxCapacity !== 'number' || !Number.isInteger(maxCapacity) || maxCapacity < 1)
        ) {
            return res.status(400).json({ error: 'Capacitatea trebuie să fie un număr întreg pozitiv.' });
        }
        if (isExclusive !== undefined && typeof isExclusive !== 'boolean') {
            return res.status(400).json({ error: 'isExclusive trebuie să fie boolean.' });
        }

        const updated = await prisma.facility.update({
            where: { id },
            data: {
                name: name !== undefined ? name.trim() : existing.name,
                type: type !== undefined ? type : existing.type,
                maxCapacity: maxCapacity !== undefined ? maxCapacity : existing.maxCapacity,
                isExclusive: isExclusive !== undefined ? isExclusive : existing.isExclusive,
            },
        });

        return res.status(200).json(updated);
    } catch (error) {
        console.error('Eroare updateFacility:', error);
        return res.status(500).json({ error: 'Eroare internă la actualizarea facilității' });
    }
};

// 5. DELETE - Eliminarea unei facilități
export const deleteFacility = async (req: Request, res: Response): Promise<Response> => {
    try {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            return res.status(400).json({ error: 'ID-ul facilității nu este valid.' });
        }

        const existing = await prisma.facility.findUnique({ where: { id } });
        if (!existing) {
            return res.status(404).json({ error: 'Facilitatea ce trebuie ștearsă nu există' });
        }

        await prisma.facility.delete({
            where: { id },
        });

        return res.status(204).send();
    } catch (error) {
        console.error('Eroare deleteFacility:', error);
        return res.status(500).json({ error: 'Eroare internă la ștergerea facilității' });
    }
};
