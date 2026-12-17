import { Prisma } from '@prisma/client';
import nodemailer, { type Transporter } from 'nodemailer';
import { prisma } from '../config/db';
import { BookingServiceError, UUID_REGEX } from './booking.service';

export type NotificationType =
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'WAITLIST_PROMOTED'
  | 'NO_SHOW_PENALTY'
  | 'BOOKING_REMINDER_2H'
  | 'MAINTENANCE_CANCELLED';

export interface NotificationDto {
  id: string;
  bookingId: string | null;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

let cachedTransporter: Transporter | null | undefined;

const getMailTransporter = (): Transporter | null => {
  if (cachedTransporter !== undefined) return cachedTransporter;
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    cachedTransporter = null;
    return null;
  }
  const port = Number(process.env.SMTP_PORT || '587');
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  cachedTransporter = nodemailer.createTransport({
    host,
    port: Number.isFinite(port) ? port : 587,
    secure,
    auth: { user, pass },
  });
  return cachedTransporter;
};

const sendOptionalEmail = async (params: {
  to: string;
  subject: string;
  text: string;
  type: NotificationType;
}): Promise<void> => {
  const transporter = getMailTransporter();
  if (!transporter) {
    console.log(`[NOTIF-DEMO] type=${params.type} to=${params.to} subject="${params.subject}"`);
    return;
  }
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();
  try {
    await transporter.sendMail({
      from,
      to: params.to,
      subject: params.subject,
      text: params.text,
    });
  } catch (error) {
    console.error(`[NOTIF-SMTP-ERROR] type=${params.type} to=${params.to}:`, error);
  }
};

export interface CreateNotificationInput {
  userId: string;
  bookingId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  recipientEmail?: string;
}

export const createNotification = async (
  input: CreateNotificationInput,
): Promise<{ created: boolean; id?: string }> => {
  try {
    const row = await prisma.notifications.create({
      data: {
        user_id: input.userId,
        booking_id: input.bookingId ?? null,
        type: input.type,
        title: input.title.slice(0, 140),
        message: input.message,
      },
      select: { id: true },
    });

    if (input.recipientEmail) {
      await sendOptionalEmail({
        to: input.recipientEmail,
        subject: `[Campus Sports USV] ${input.title}`,
        text: input.message,
        type: input.type,
      });
    }
    return { created: true, id: row.id };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { created: false };
    }
    throw error;
  }
};

export const dispatchNotificationSafe = async (input: CreateNotificationInput): Promise<boolean> => {
  try {
    const res = await createNotification(input);
    return res.created;
  } catch (error) {
    console.error(`[NOTIF-ERROR] type=${input.type}:`, error);
    return false;
  }
};

interface BookingNotificationBase {
  userId: string;
  recipientEmail?: string;
  bookingId: string;
  facilityName: string;
  bookingDate: string;
  hour: string;
}

export const notifyBookingConfirmed = (
  data: BookingNotificationBase & { pinCode: string },
): Promise<boolean> =>
  dispatchNotificationSafe({
    userId: data.userId,
    bookingId: data.bookingId,
    type: 'BOOKING_CONFIRMED',
    title: 'Rezervare confirmată',
    message: `Rezervarea ta la ${data.facilityName} (${data.bookingDate}, ora ${data.hour}) a fost confirmată. Cod PIN check-in: ${data.pinCode}.`,
    recipientEmail: data.recipientEmail,
  });

export const notifyBookingCancelled = (
  data: BookingNotificationBase & { reason: string },
): Promise<boolean> =>
  dispatchNotificationSafe({
    userId: data.userId,
    bookingId: data.bookingId,
    type: 'BOOKING_CANCELLED',
    title: 'Rezervare anulată',
    message: `Rezervarea ta la ${data.facilityName} (${data.bookingDate}, ora ${data.hour}) a fost anulată (${data.reason}).`,
    recipientEmail: data.recipientEmail,
  });

export const notifyMaintenanceCancelled = (
  data: BookingNotificationBase & { reason: string },
): Promise<boolean> =>
  dispatchNotificationSafe({
    userId: data.userId,
    bookingId: data.bookingId,
    type: 'MAINTENANCE_CANCELLED',
    title: 'Rezervare anulată (mentenanță)',
    message: `Rezervarea ta la ${data.facilityName} (${data.bookingDate}, ora ${data.hour}) a fost anulată fără penalizare din cauza lucrărilor de mentenanță: ${data.reason}.`,
    recipientEmail: data.recipientEmail,
  });

export const notifyNoShowPenalty = (
  data: BookingNotificationBase & { activeStrikes: number; suspendedUntil: Date | null },
): Promise<boolean> => {
  const suspensionNote = data.suspendedUntil
    ? ` Contul a fost suspendat până la ${data.suspendedUntil.toISOString().slice(0, 10)}.`
    : '';
  return dispatchNotificationSafe({
    userId: data.userId,
    bookingId: data.bookingId,
    type: 'NO_SHOW_PENALTY',
    title: 'Penalizare No-Show înregistrată',
    message: `Ai primit o penalizare (strike ${data.activeStrikes}/2) pentru lipsa check-in-ului la ${data.facilityName} (${data.bookingDate}, ora ${data.hour}).${suspensionNote}`,
    recipientEmail: data.recipientEmail,
  });
};

export const notifyWaitlistPromotion = (
  data: BookingNotificationBase & { pinCode: string },
): Promise<boolean> =>
  dispatchNotificationSafe({
    userId: data.userId,
    bookingId: data.bookingId,
    type: 'WAITLIST_PROMOTED',
    title: 'Ai fost promovat din lista de așteptare',
    message: `S-a eliberat un loc la ${data.facilityName} (${data.bookingDate}, ora ${data.hour}). Rezervarea ta este acum confirmată. Cod PIN check-in: ${data.pinCode}.`,
    recipientEmail: data.recipientEmail,
  });

export const notifyBookingReminder2h = (
  data: BookingNotificationBase & { pinCode: string },
): Promise<boolean> =>
  dispatchNotificationSafe({
    userId: data.userId,
    bookingId: data.bookingId,
    type: 'BOOKING_REMINDER_2H',
    title: 'Reminder rezervare (în curând)',
    message: `Rezervarea ta la ${data.facilityName} începe la ora ${data.hour} (${data.bookingDate}). Prezintă-te la recepție cu codul PIN ${data.pinCode} în fereastra ±15 minute.`,
    recipientEmail: data.recipientEmail,
  });

export const listUserNotifications = async (
  userId: string,
  unreadOnly = false,
): Promise<{ unreadCount: number; items: NotificationDto[] }> => {
  const [unreadCount, rows] = await Promise.all([
    prisma.notifications.count({ where: { user_id: userId, is_read: false } }),
    prisma.notifications.findMany({
      where: { user_id: userId, ...(unreadOnly ? { is_read: false } : {}) },
      orderBy: { created_at: 'desc' },
      take: 50,
    }),
  ]);

  return {
    unreadCount,
    items: rows.map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      type: row.type as NotificationType,
      title: row.title,
      message: row.message,
      isRead: row.is_read,
      createdAt: row.created_at.toISOString(),
    })),
  };
};

export const markNotificationRead = async (
  notificationId: string,
  userId: string,
): Promise<{ id: string; isRead: boolean }> => {
  if (!UUID_REGEX.test(notificationId)) {
    throw new BookingServiceError('ID-ul notificării nu este valid.', 400);
  }
  const existing = await prisma.notifications.findUnique({
    where: { id: notificationId },
    select: { id: true, user_id: true, is_read: true },
  });
  if (!existing) {
    throw new BookingServiceError('Notificarea nu există.', 404);
  }
  if (existing.user_id !== userId) {
    throw new BookingServiceError('Nu poți modifica notificarea altui utilizator.', 403);
  }
  if (!existing.is_read) {
    await prisma.notifications.update({
      where: { id: existing.id },
      data: { is_read: true },
    });
  }
  return { id: existing.id, isRead: true };
};

export const markAllNotificationsRead = async (
  userId: string,
): Promise<{ updatedCount: number }> => {
  const result = await prisma.notifications.updateMany({
    where: { user_id: userId, is_read: false },
    data: { is_read: true },
  });
  return { updatedCount: result.count };
};
