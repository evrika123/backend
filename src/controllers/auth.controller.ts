import { Request, Response } from 'express';
import crypto from 'crypto';
import { prisma } from '../config/db';

export const getUsers = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const users = await prisma.users.findMany({
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        registration_number: true,
        department: true,
        academic_rank: true,
      },
      orderBy: { created_at: 'asc' },
    });

    const formatted = users.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      role: u.role,
      registrationNumber: u.registration_number,
      department: u.department,
      academicRank: u.academic_rank,
    }));

    return res.status(200).json(formatted);
  } catch (error) {
    console.error('Eroare getUsers:', error);
    return res.status(500).json({ error: 'Eroare internă la interogarea utilizatorilor din baza de date' });
  }
};

export const login = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Adresa de email este obligatorie' });
    }

    const normalized = String(email).trim().toLowerCase();
    const user = await prisma.users.findUnique({
      where: { email: normalized },
    });

    if (!user) {
      return res.status(404).json({
        error: `Utilizatorul cu emailul "${normalized}" nu a fost găsit în baza de date PostgreSQL.`,
      });
    }

    if (user.is_suspended_until && new Date(user.is_suspended_until) > new Date()) {
      return res.status(403).json({
        error: `Cont suspendat temporar până la ${user.is_suspended_until.toISOString()}.`,
      });
    }

    const secret = process.env.JWT_SECRET || 'usv-default-secret';
    const payload = JSON.stringify({ id: user.id, email: user.email, role: user.role, exp: Date.now() + 86400000 });
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const token = `${Buffer.from(payload).toString('base64url')}.${signature}`;

    return res.status(200).json({
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      token,
    });
  } catch (error) {
    console.error('Eroare login:', error);
    return res.status(500).json({ error: 'Eroare internă la autentificare' });
  }
};

