const test = require('node:test');
const assert = require('node:assert/strict');

const {
  evaluateCheckInWindow,
  parseQrCheckInPayload,
  CHECKIN_WINDOW_MS,
} = require('../dist/services/checkin.service');
const {
  BookingServiceError,
  parseBookingDate,
  parseHour,
} = require('../dist/services/booking.service');
const { isTimeOverlapping } = require('../dist/services/maintenance.service');
const {
  buildStatsCsv,
  escapeCsvCell,
  parseStatsDateRange,
} = require('../dist/services/stats.service');

test('evaluateCheckInWindow respectă fereastra exactă ±15 minute', () => {
  const start = Date.parse('2026-12-16T10:00:00Z');
  assert.equal(evaluateCheckInWindow(start, start - CHECKIN_WINDOW_MS - 1), 'TOO_EARLY');
  assert.equal(evaluateCheckInWindow(start, start - CHECKIN_WINDOW_MS), 'OK');
  assert.equal(evaluateCheckInWindow(start, start), 'OK');
  assert.equal(evaluateCheckInWindow(start, start + CHECKIN_WINDOW_MS), 'OK');
  assert.equal(evaluateCheckInWindow(start, start + CHECKIN_WINDOW_MS + 1), 'EXPIRED');
});

test('parseQrCheckInPayload validează și normalizează payload-ul QR', () => {
  const valid = parseQrCheckInPayload('  CSB-USV:9A1B2C3D-1111-4A2B-8C3D-000000000001:4821  ');
  assert.deepEqual(valid, {
    bookingId: '9a1b2c3d-1111-4a2b-8c3d-000000000001',
    pinCode: '4821',
  });

  assert.equal(parseQrCheckInPayload('OTHER:9a1b2c3d-1111-4a2b-8c3d-000000000001:4821'), null);
  assert.equal(parseQrCheckInPayload('CSB-USV:not-a-uuid:4821'), null);
  assert.equal(parseQrCheckInPayload('CSB-USV:9a1b2c3d-1111-4a2b-8c3d-000000000001:123'), null);
  assert.equal(parseQrCheckInPayload(''), null);
});

test('escapeCsvCell previne CSV formula injection și escapează delimitatorii', () => {
  assert.equal(escapeCsvCell('Teren Fotbal'), 'Teren Fotbal');
  assert.equal(escapeCsvCell(null), '');
  assert.equal(escapeCsvCell('Sala "A", Nord'), '"Sala ""A"", Nord"');
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('+1+2'), "'+1+2");
  assert.equal(escapeCsvCell('-10'), "'-10");
  assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
});

test('buildStatsCsv include BOM UTF-8 și secțiunile principale', () => {
  const csv = buildStatsCsv({
    period: { from: '2026-12-01', to: '2026-12-10', days: 10 },
    totals: {
      totalBookings: 5,
      confirmed: 1,
      checkedIn: 1,
      completed: 2,
      noShow: 1,
      cancelledStudent: 0,
      cancelledAdmin: 0,
      activePenalties: 1,
      suspendedUsers: 0,
      maintenanceBlocks: 0,
    },
    noShowRatePercent: 25,
    byFacility: [
      {
        facilityId: 'f1',
        name: 'Teren, "Test"',
        type: 'TENNIS',
        totalBookings: 5,
        utilizedBookings: 4,
        noShowCount: 1,
        totalCapacitySlots: 130,
        occupancyRatePercent: 3.1,
      },
    ],
    hourlyDistribution: [{ hour: '08:00', count: 2 }],
    peakHours: [{ hour: '08:00', count: 2 }],
  });

  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.match(csv, /"Teren, ""Test""",TENNIS,5,4,1,130,3\.1/);
  assert.match(csv, /Sumar,Rata No-Show \(%\),25/);
});

test('parseBookingDate și parseHour resping valori calendaristice/orare invalide', () => {
  assert.equal(parseBookingDate('2024-02-29').toISOString().slice(0, 10), '2024-02-29');
  assert.throws(() => parseBookingDate('2026-02-30'), BookingServiceError);
  assert.throws(() => parseBookingDate('16-12-2026'), BookingServiceError);

  assert.equal(parseHour('09:30').toISOString().slice(11, 16), '09:30');
  assert.throws(() => parseHour('25:00'), BookingServiceError);
  assert.throws(() => parseHour('9:00'), BookingServiceError);
});

test('parseStatsDateRange validează ordinea și durata maximă (366 zile)', () => {
  const ok = parseStatsDateRange('2026-12-01', '2026-12-16');
  assert.equal(ok.days, 16);
  assert.throws(() => parseStatsDateRange('2026-12-16', '2026-12-01'), BookingServiceError);
  assert.throws(() => parseStatsDateRange('2025-01-01', '2026-01-03'), BookingServiceError);
});

test('isTimeOverlapping tratează corect intervalele adiacente și suprapuse', () => {
  const t = (hm) => new Date(`1970-01-01T${hm}:00.000Z`);
  assert.equal(isTimeOverlapping(t('08:00'), t('09:00'), t('09:00'), t('10:00')), false);
  assert.equal(isTimeOverlapping(t('08:00'), t('09:00'), t('10:00'), t('11:00')), false);
  assert.equal(isTimeOverlapping(t('08:00'), t('09:00'), t('08:30'), t('09:30')), true);
  assert.equal(isTimeOverlapping(t('09:00'), t('10:00'), t('08:00'), t('12:00')), true);
});
