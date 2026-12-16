import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { prisma } from '../config/db';
import { createAuthToken } from '../middleware/auth.middleware';

const isInstitutionalEmailForRole = (email: string, role: string): boolean => {
  const studentEmail = /^[^@\s]+@student\.usv\.ro$/i.test(email);
  const staffEmail = /^[^@\s]+@usv\.ro$/i.test(email);
  return role === 'STUDENT' ? studentEmail : (role === 'PROFESSOR' || role === 'ADMIN') && staffEmail;
};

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
    const body = req.body as { email?: unknown; password?: unknown };
    const { email, password } = body;
    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'Adresa de email este obligatorie' });
    }
    if (typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ error: 'Parola este obligatorie.' });
    }

    const normalized = email.trim().toLowerCase();
    if (
      !/^[^@\s]+@student\.usv\.ro$/.test(normalized) &&
      !/^[^@\s]+@usv\.ro$/.test(normalized)
    ) {
      return res.status(403).json({ error: 'Folosește o adresă instituțională USV validă.' });
    }

    const user = await prisma.users.findUnique({
      where: { email: normalized },
    });

    if (!user) {
      return res.status(404).json({
        error: 'Utilizatorul nu a fost găsit.',
      });
    }

    if (!isInstitutionalEmailForRole(user.email, user.role)) {
      return res.status(403).json({ error: 'Domeniul adresei nu corespunde rolului contului.' });
    }

    const passwordValid =
      typeof user.password_hash === 'string' && user.password_hash.startsWith('$2')
        ? await bcrypt.compare(password, user.password_hash)
        : false;
    if (!passwordValid) {
      return res.status(401).json({ error: 'Parolă incorectă.' });
    }

    if (user.is_suspended_until && new Date(user.is_suspended_until) > new Date()) {
      return res.status(403).json({
        error: `Cont suspendat temporar până la ${user.is_suspended_until.toISOString()}.`,
      });
    }

    if (user.role !== 'STUDENT' && user.role !== 'PROFESSOR' && user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Rolul contului nu este valid.' });
    }

    const token = createAuthToken({ id: user.id, email: user.email, role: user.role });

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

