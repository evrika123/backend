import { Request, Response } from 'express';
import { prisma } from '../config/db';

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

// 3. CREATE - Înregistrarea unei facilități noi
export const createFacility = async (req: Request, res: Response): Promise<Response> => {
    try {
        const { name, type, maxCapacity, isExclusive } = req.body;

        if (!name || !type) {
            return res.status(400).json({ error: 'Câmpurile "name" și "type" sunt obligatorii' });
        }

        const validTypes = ['FOOTBALL', 'TENNIS', 'POOL', 'FITNESS'];
        if (!validTypes.includes(type)) {
            return res.status(400).json({ error: 'Tip invalid. Valori permise: FOOTBALL, TENNIS, POOL, FITNESS' });
        }

        const newFacility = await prisma.facility.create({
            data: {
                name: String(name).trim(),
                type,
                maxCapacity: maxCapacity !== undefined ? Number(maxCapacity) : 1,
                isExclusive: isExclusive !== undefined ? Boolean(isExclusive) : true,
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
        const { name, type, maxCapacity, isExclusive } = req.body;

        // Verificare existență
        const existing = await prisma.facility.findUnique({ where: { id } });
        if (!existing) {
            return res.status(404).json({ error: 'Facilitatea ce trebuie actualizată nu există' });
        }

        const updated = await prisma.facility.update({
            where: { id },
            data: {
                name: name !== undefined ? String(name).trim() : existing.name,
                type: type !== undefined ? type : existing.type,
                maxCapacity: maxCapacity !== undefined ? Number(maxCapacity) : existing.maxCapacity,
                isExclusive: isExclusive !== undefined ? Boolean(isExclusive) : existing.isExclusive,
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