import { prisma } from '../config/db';
import { BookingServiceError, getCampusNowParts, parseBookingDate } from './booking.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;

export const escapeCsvCell = (value: unknown): string => {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export interface StatsDateRange {
  fromStr: string;
  toStr: string;
  fromDate: Date;
  toDate: Date;
  days: number;
}

export const parseStatsDateRange = (fromParam?: unknown, toParam?: unknown): StatsDateRange => {
  const campusToday = getCampusNowParts().todayUtcDate;
  const defaultTo = campusToday;
  const defaultFrom = new Date(campusToday.getTime() - 29 * DAY_MS);

  const fromDate =
    fromParam === undefined || fromParam === '' ? defaultFrom : parseBookingDate(fromParam);
  const toDate = toParam === undefined || toParam === '' ? defaultTo : parseBookingDate(toParam);

  if (toDate < fromDate) {
    throw new BookingServiceError('Data de sfârșit (to) trebuie să fie cel puțin data de început (from).', 400);
  }
  const days = Math.round((toDate.getTime() - fromDate.getTime()) / DAY_MS) + 1;
  if (days > MAX_RANGE_DAYS) {
    throw new BookingServiceError(`Intervalul statistic poate avea cel mult ${MAX_RANGE_DAYS} de zile.`, 400);
  }

  return {
    fromStr: fromDate.toISOString().slice(0, 10),
    toStr: toDate.toISOString().slice(0, 10),
    fromDate,
    toDate,
    days,
  };
};

export interface FacilityStatsItem {
  facilityId: string;
  name: string;
  type: string;
  totalBookings: number;
  utilizedBookings: number;
  noShowCount: number;
  totalCapacitySlots: number;
  occupancyRatePercent: number;
}

export interface HourStatsItem {
  hour: string;
  count: number;
}

export interface StatsOverview {
  period: { from: string; to: string; days: number };
  totals: {
    totalBookings: number;
    confirmed: number;
    checkedIn: number;
    completed: number;
    noShow: number;
    cancelledStudent: number;
    cancelledAdmin: number;
    activePenalties: number;
    suspendedUsers: number;
    maintenanceBlocks: number;
  };
  noShowRatePercent: number;
  byFacility: FacilityStatsItem[];
  hourlyDistribution: HourStatsItem[];
  peakHours: HourStatsItem[];
}

export const getStatsOverview = async (range: StatsDateRange): Promise<StatsOverview> => {
  const now = new Date();
  const [facilities, bookings, activePenalties, suspendedUsers, maintenanceBlocks] = await Promise.all([
    prisma.facility.findMany({
      include: {
        time_slots: { select: { day_of_week: true } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.bookings.findMany({
      where: {
        booking_date: { gte: range.fromDate, lte: range.toDate },
      },
      select: {
        status: true,
        time_slots: {
          select: {
            facility_id: true,
            start_time: true,
          },
        },
      },
    }),
    prisma.penalties.count({ where: { expires_at: { gt: now } } }),
    prisma.users.count({ where: { is_suspended_until: { gt: now } } }),
    prisma.maintenance_blocks.count({
      where: {
        start_date: { lte: range.toDate },
        end_date: { gte: range.fromDate },
      },
    }),
  ]);

  const weekdayCounts = new Map<number, number>();
  for (let offset = 0; offset < range.days; offset += 1) {
    const d = new Date(range.fromDate.getTime() + offset * DAY_MS);
    const dow = d.getUTCDay() || 7;
    weekdayCounts.set(dow, (weekdayCounts.get(dow) ?? 0) + 1);
  }

  const totals = {
    totalBookings: bookings.length,
    confirmed: 0,
    checkedIn: 0,
    completed: 0,
    noShow: 0,
    cancelledStudent: 0,
    cancelledAdmin: 0,
    activePenalties,
    suspendedUsers,
    maintenanceBlocks,
  };

  const facilityAcc = new Map<string, { total: number; utilized: number; noShow: number }>();
  const hourCounts = new Map<string, number>();

  for (const b of bookings) {
    switch (b.status) {
      case 'CONFIRMED':
        totals.confirmed += 1;
        break;
      case 'CHECKED_IN':
        totals.checkedIn += 1;
        break;
      case 'COMPLETED':
        totals.completed += 1;
        break;
      case 'NO_SHOW':
        totals.noShow += 1;
        break;
      case 'CANCELLED_STUDENT':
        totals.cancelledStudent += 1;
        break;
      case 'CANCELLED_ADMIN':
        totals.cancelledAdmin += 1;
        break;
      default:
        break;
    }

    const fid = b.time_slots.facility_id;
    const acc = facilityAcc.get(fid) ?? { total: 0, utilized: 0, noShow: 0 };
    acc.total += 1;
    if (b.status === 'CONFIRMED' || b.status === 'CHECKED_IN' || b.status === 'COMPLETED') {
      acc.utilized += 1;
      const hour = b.time_slots.start_time.toISOString().slice(11, 16);
      hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1);
    } else if (b.status === 'NO_SHOW') {
      acc.noShow += 1;
    }
    facilityAcc.set(fid, acc);
  }

  const attendedOrMissed = totals.checkedIn + totals.completed + totals.noShow;
  const noShowRatePercent =
    attendedOrMissed > 0 ? Math.round((totals.noShow / attendedOrMissed) * 1000) / 10 : 0;

  const byFacility: FacilityStatsItem[] = facilities
    .map((f) => {
      const effectiveCapacity = f.isExclusive ? 1 : f.maxCapacity;
      let totalCapacitySlots = 0;
      for (const slot of f.time_slots) {
        totalCapacitySlots += (weekdayCounts.get(slot.day_of_week) ?? 0) * effectiveCapacity;
      }
      const acc = facilityAcc.get(f.id) ?? { total: 0, utilized: 0, noShow: 0 };
      const occupancyRatePercent =
        totalCapacitySlots > 0 ? Math.round((acc.utilized / totalCapacitySlots) * 1000) / 10 : 0;
      return {
        facilityId: f.id,
        name: f.name,
        type: f.type,
        totalBookings: acc.total,
        utilizedBookings: acc.utilized,
        noShowCount: acc.noShow,
        totalCapacitySlots,
        occupancyRatePercent,
      };
    })
    .sort((a, b) => b.occupancyRatePercent - a.occupancyRatePercent || b.utilizedBookings - a.utilizedBookings);

  const hourlyDistribution: HourStatsItem[] = Array.from({ length: 13 }, (_, idx) => {
    const hour = `${String(8 + idx).padStart(2, '0')}:00`;
    return { hour, count: hourCounts.get(hour) ?? 0 };
  });

  const peakHours = [...hourlyDistribution]
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || a.hour.localeCompare(b.hour))
    .slice(0, 5);

  return {
    period: { from: range.fromStr, to: range.toStr, days: range.days },
    totals,
    noShowRatePercent,
    byFacility,
    hourlyDistribution,
    peakHours,
  };
};

export const buildStatsCsv = (overview: StatsOverview): string => {
  const row = (cells: unknown[]) => cells.map(escapeCsvCell).join(',');
  const lines: string[] = [
    row(['Sectiune', 'Indicator', 'Valoare']),
    row(['Perioada', 'De la', overview.period.from]),
    row(['Perioada', 'Pana la', overview.period.to]),
    row(['Perioada', 'Zile', overview.period.days]),
    row(['Sumar', 'Total rezervari', overview.totals.totalBookings]),
    row(['Sumar', 'Confirmate', overview.totals.confirmed]),
    row(['Sumar', 'Check-in efectuat', overview.totals.checkedIn]),
    row(['Sumar', 'Finalizate', overview.totals.completed]),
    row(['Sumar', 'No-Show', overview.totals.noShow]),
    row(['Sumar', 'Rata No-Show (%)', overview.noShowRatePercent]),
    row(['Sumar', 'Anulate de student', overview.totals.cancelledStudent]),
    row(['Sumar', 'Anulate de admin', overview.totals.cancelledAdmin]),
    row(['Sumar', 'Penalizari active', overview.totals.activePenalties]),
    row(['Sumar', 'Conturi suspendate', overview.totals.suspendedUsers]),
    row(['Sumar', 'Blocaje mentenanta', overview.totals.maintenanceBlocks]),
    '',
    row([
      'Facilitate',
      'Tip',
      'Total rezervari',
      'Rezervari active/finalizate',
      'No-Show',
      'Capacitate totala sloturi',
      'Grad ocupare (%)',
    ]),
    ...overview.byFacility.map((f) =>
      row([
        f.name,
        f.type,
        f.totalBookings,
        f.utilizedBookings,
        f.noShowCount,
        f.totalCapacitySlots,
        f.occupancyRatePercent,
      ]),
    ),
    '',
    row(['Ora', 'Rezervari active/finalizate']),
    ...overview.hourlyDistribution.map((h) => row([h.hour, h.count])),
  ];

  return `\uFEFF${lines.join('\r\n')}\r\n`;
};
