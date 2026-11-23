import { Request, Response } from 'express';
import { prisma } from '../config/db';
import { BookingServiceError, parseBookingDate } from '../services/booking.service';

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
            : new Date().toISOString().slice(0, 10);
        const bookingDate = parseBookingDate(dateString);
        const dayOfWeek = bookingDate.getUTCDay() || 7;
        const slots = await prisma.time_slots.findMany({
            where: { facility_id: facility.id, day_of_week: dayOfWeek },
            orderBy: { start_time: 'asc' },
        });

        const result = await Promise.all(slots.map(async (slot) => {
            const [bookedCount, block, waitlistCount] = await Promise.all([
                prisma.bookings.count({
                    where: {
                        slot_id: slot.id,
                        booking_date: bookingDate,
                        status: { in: ['CONFIRMED', 'CHECKED_IN'] },
                    },
                }),
                prisma.academic_blocks.findFirst({
                    where: {
                        slot_id: slot.id,
                        start_date: { lte: bookingDate },
                        end_date: { gte: bookingDate },
                    },
                    select: { id: true, course_name: true },
                }),
                prisma.waitlist_entries.count({
                    where: {
                        slot_id: slot.id,
                        booking_date: bookingDate,
                        status: 'WAITING',
                    },
                }),
            ]);
            const capacity = facility.isExclusive ? 1 : facility.maxCapacity;
            const remaining = Math.max(0, capacity - bookedCount);
            const status = block ? 'DIDACTIC_BLOCKED' : remaining > 0 ? 'AVAILABLE' : 'OCCUPIED';
            return {
                id: slot.id,
                dayIndex: slot.day_of_week - 1,
                startTime: slot.start_time.toISOString().slice(11, 16),
                endTime: slot.end_time.toISOString().slice(11, 16),
                bookingDate: dateString,
                capacity,
                bookedCount,
                waitlistCount,
                remaining: block ? 0 : remaining,
                status,
                academicBlock: block ? { id: block.id, courseName: block.course_name } : null,
            };
        }));
        return res.status(200).json(result);
    } catch (error) {
        if (error instanceof BookingServiceError) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error('Eroare getFacilitySlots:', error);
        return res.status(500).json({ error: 'Eroare la preluarea disponibilității sloturilor.' });
    }
};

// 3. CREATE - Înregistrarea unei facilități noi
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

        const newFacility = await prisma.facility.create({
            data: {
                name: name.trim(),
                type,
                maxCapacity: maxCapacity !== undefined ? maxCapacity : 1,
                isExclusive: isExclusive !== undefined ? isExclusive : true,
            },
        });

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