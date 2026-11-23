const { PrismaClient } = require('@prisma/client');
require('dotenv').config();

const prisma = new PrismaClient();

async function runSeed() {
  console.log('--- Începere populare simulare Supabase (Campus Sports USV) ---');

  // 1. UTILIZATORI INSTITUȚIONALI USV
  const usersData = [
    {
      id: '9a1b2c3d-1111-4a2b-8c3d-000000000001',
      email: 'levi.clipa@student.usv.ro',
      password_hash: '$2a$12$e8vK...hashLevi',
      full_name: 'Clipa Levi Evelin',
      role: 'STUDENT',
      registration_number: '3142A01',
      department: 'Calculatoare și Tehnologia Informației',
    },
    {
      id: '9a1b2c3d-2222-4a2b-8c3d-000000000002',
      email: 'rebeca.hutu@student.usv.ro',
      password_hash: '$2a$12$e8vK...hashRebeca',
      full_name: 'Hutu Rebeca Erica',
      role: 'STUDENT',
      registration_number: '3142A02',
      department: 'Calculatoare și Tehnologia Informației',
    },
    {
      id: '9a1b2c3d-3333-4a2b-8c3d-000000000003',
      email: 'mihai.popescu@usv.ro',
      password_hash: '$2a$12$e8vK...hashProf',
      full_name: 'Conf. dr. Mihai Popescu',
      role: 'PROFESSOR',
      department: 'Educație Fizică și Sport',
      academic_rank: 'Conferențiar',
    },
    {
      id: '9a1b2c3d-4444-4a2b-8c3d-000000000004',
      email: 'admin.complex@usv.ro',
      password_hash: '$2a$12$e8vK...hashAdmin',
      full_name: 'Recepție Complex Sportiv USV',
      role: 'ADMIN',
      department: 'Administrație Campus',
    },
    {
      id: '9a1b2c3d-5555-4a2b-8c3d-000000000005',
      email: 'andrei.suciu@student.usv.ro',
      password_hash: '$2a$12$e8vK...hashAndrei',
      full_name: 'Suciu Andrei Nicolae',
      role: 'STUDENT',
      registration_number: '3142A03',
      department: 'Inginerie Electronică și Telecomunicații',
    },
    {
      id: '9a1b2c3d-6666-4a2b-8c3d-000000000006',
      email: 'ioana.morar@student.usv.ro',
      password_hash: '$2a$12$e8vK...hashIoana',
      full_name: 'Morar Ioana Camelia',
      role: 'STUDENT',
      registration_number: '3142A04',
      department: 'Educație Fizică și Sport',
    },
    {
      id: '9a1b2c3d-7777-4a2b-8c3d-000000000007',
      email: 'vlad.tudor@student.usv.ro',
      password_hash: '$2a$12$e8vK...hashVlad',
      full_name: 'Tudor Vlad Gabriel',
      role: 'STUDENT',
      registration_number: '3142A05',
      department: 'Științe Economice și Administrație Publică',
    },
    {
      id: '9a1b2c3d-8888-4a2b-8c3d-000000000008',
      email: 'elena.rusu@usv.ro',
      password_hash: '$2a$12$e8vK...hashElena',
      full_name: 'Conf. dr. Elena Rusu',
      role: 'PROFESSOR',
      department: 'Educație Fizică și Sport',
      academic_rank: 'Conferențiar',
    },
  ];

  console.log(`Sincronizare ${usersData.length} utilizatori instituționali...`);
  for (const u of usersData) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO users (id, email, password_hash, full_name, role, registration_number, department, academic_rank)
      VALUES ('${u.id}'::uuid, '${u.email}', '${u.password_hash}', '${u.full_name}', '${u.role}', ${u.registration_number ? `'${u.registration_number}'` : 'NULL'}, ${u.department ? `'${u.department}'` : 'NULL'}, ${u.academic_rank ? `'${u.academic_rank}'` : 'NULL'})
      ON CONFLICT (email) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        role = EXCLUDED.role,
        department = EXCLUDED.department,
        academic_rank = EXCLUDED.academic_rank;
    `);
  }

  // 2. FACILITĂȚI SPORTIVE USV
  const facilitiesData = [
    {
      id: 'f1000001-aaaa-4b00-8000-000000000001',
      name: 'Teren Sintetic Fotbal 2',
      type: 'FOOTBALL',
      max_capacity: 1,
      is_exclusive: true,
    },
    {
      id: 'f1000002-aaaa-4b00-8000-000000000002',
      name: 'Teren Tenis Nr. 2',
      type: 'TENNIS',
      max_capacity: 1,
      is_exclusive: true,
    },
    {
      id: 'f1000003-aaaa-4b00-8000-000000000003',
      name: 'Bazin Didactic Inot',
      type: 'POOL',
      max_capacity: 15,
      is_exclusive: false,
    },
    {
      id: 'f1000004-aaaa-4b00-8000-000000000004',
      name: 'Sala Cardio & Functional',
      type: 'FITNESS',
      max_capacity: 20,
      is_exclusive: false,
    },
  ];

  console.log(`Sincronizare ${facilitiesData.length} facilități sportive...`);
  for (const f of facilitiesData) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO facilities (id, name, type, max_capacity, is_exclusive)
      VALUES ('${f.id}'::uuid, '${f.name}', '${f.type}', ${f.max_capacity}, ${f.is_exclusive})
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        type = EXCLUDED.type,
        max_capacity = EXCLUDED.max_capacity,
        is_exclusive = EXCLUDED.is_exclusive;
    `);
  }

  // Curățăm datele vechi dependente pentru a reconstrui simularea curată
  console.log('Curățare tabele dependente (penalties, waitlist, bookings, academic_blocks)...');
  await prisma.$executeRawUnsafe('DELETE FROM penalties;');
  await prisma.$executeRawUnsafe('DELETE FROM waitlist_entries;');
  await prisma.$executeRawUnsafe('DELETE FROM bookings;');
  await prisma.$executeRawUnsafe('DELETE FROM academic_blocks;');
  await prisma.$executeRawUnsafe('DELETE FROM time_slots;');

  // 3. GENERARE TIME SLOTS PENTRU FIECARE TEREN / FACILITATE
  // Zile: 1..7 (Luni .. Duminică), Ore: 08:00 - 20:00 (13 intervale pe zi)
  const hours = [
    { start: '08:00:00', end: '09:00:00' },
    { start: '09:00:00', end: '10:00:00' },
    { start: '10:00:00', end: '11:00:00' },
    { start: '11:00:00', end: '12:00:00' },
    { start: '12:00:00', end: '13:00:00' },
    { start: '13:00:00', end: '14:00:00' },
    { start: '14:00:00', end: '15:00:00' },
    { start: '15:00:00', end: '16:00:00' },
    { start: '16:00:00', end: '17:00:00' },
    { start: '17:00:00', end: '18:00:00' },
    { start: '18:00:00', end: '19:00:00' },
    { start: '19:00:00', end: '20:00:00' },
    { start: '20:00:00', end: '21:00:00' },
  ];

  console.log('Generare orar complet time_slots (4 terenuri x 7 zile x 13 ore = 364 sloturi)...');
  for (const f of facilitiesData) {
    for (let day = 1; day <= 7; day++) {
      for (const h of hours) {
        await prisma.$executeRawUnsafe(`
          INSERT INTO time_slots (facility_id, day_of_week, start_time, end_time)
          VALUES ('${f.id}'::uuid, ${day}, '${h.start}'::time, '${h.end}'::time)
          ON CONFLICT (facility_id, day_of_week, start_time) DO NOTHING;
        `);
      }
    }
  }

  // Mapare rapidă a sloturilor pentru a obține ID-ul fiecărui slot
  const allSlots = await prisma.$queryRawUnsafe(`
    SELECT id, facility_id, day_of_week, start_time::text as start_time FROM time_slots;
  `);

  const slotMap = new Map();
  for (const s of allSlots) {
    const key = `${s.facility_id}_${s.day_of_week}_${s.start_time.substring(0, 5)}`;
    slotMap.set(key, s.id);
  }

  const getSlot = (facilityId, dayOfWeek, hour) => {
    const key = `${facilityId}_${dayOfWeek}_${hour}`;
    const id = slotMap.get(key);
    if (!id) throw new Error(`Slot negăsit pentru: ${key}`);
    return id;
  };

  const fotbalId = 'f1000001-aaaa-4b00-8000-000000000001';
  const tenisId = 'f1000002-aaaa-4b00-8000-000000000002';
  const bazinId = 'f1000003-aaaa-4b00-8000-000000000003';
  const fitnessId = 'f1000004-aaaa-4b00-8000-000000000004';

  const profPopescu = '9a1b2c3d-3333-4a2b-8c3d-000000000003';
  const profRusu = '9a1b2c3d-8888-4a2b-8c3d-000000000008';

  const leviStudent = '9a1b2c3d-1111-4a2b-8c3d-000000000001';
  const rebecaStudent = '9a1b2c3d-2222-4a2b-8c3d-000000000002';
  const andreiStudent = '9a1b2c3d-5555-4a2b-8c3d-000000000005';
  const ioanaStudent = '9a1b2c3d-6666-4a2b-8c3d-000000000006';
  const vladStudent = '9a1b2c3d-7777-4a2b-8c3d-000000000007';

  // 4. BLOCAJE DIDACTICE (ACADEMIC BLOCKS)
  console.log('Inserare blocaje didactice pe fiecare facilitate...');
  const academicData = [
    // Teren Fotbal
    {
      prof: profPopescu,
      slot: getSlot(fotbalId, 2, '10:00'),
      name: 'Educație Fizică - Fotbal FIESC Anul I',
    },
    {
      prof: profPopescu,
      slot: getSlot(fotbalId, 2, '11:00'),
      name: 'Educație Fizică - Fotbal FIESC Anul I',
    },
    {
      prof: profRusu,
      slot: getSlot(fotbalId, 4, '14:00'),
      name: 'Campionat Universitar Fotbal USV',
    },
    {
      prof: profRusu,
      slot: getSlot(fotbalId, 4, '15:00'),
      name: 'Campionat Universitar Fotbal USV',
    },
    // Teren Tenis
    {
      prof: profPopescu,
      slot: getSlot(tenisId, 3, '09:00'),
      name: 'Metodica Tenisului de Câmp - FEFS',
    },
    {
      prof: profPopescu,
      slot: getSlot(tenisId, 3, '10:00'),
      name: 'Metodica Tenisului de Câmp - FEFS',
    },
    {
      prof: profRusu,
      slot: getSlot(tenisId, 5, '10:00'),
      name: 'Antrenament Lot Reprezentativ Tenis USV',
    },
    {
      prof: profRusu,
      slot: getSlot(tenisId, 5, '11:00'),
      name: 'Antrenament Lot Reprezentativ Tenis USV',
    },
    // Bazin Didactic Inot
    {
      prof: profRusu,
      slot: getSlot(bazinId, 1, '08:00'),
      name: 'Natație Curs Practic - Grupa 1 FIESC',
    },
    {
      prof: profRusu,
      slot: getSlot(bazinId, 1, '09:00'),
      name: 'Natație Curs Practic - Grupa 1 FIESC',
    },
    {
      prof: profRusu,
      slot: getSlot(bazinId, 3, '08:00'),
      name: 'Natație Curs Practic - Grupa 2 FEFS',
    },
    {
      prof: profRusu,
      slot: getSlot(bazinId, 3, '09:00'),
      name: 'Natație Curs Practic - Grupa 2 FEFS',
    },
    {
      prof: profPopescu,
      slot: getSlot(bazinId, 5, '14:00'),
      name: 'Pregătire Natație Studenți Anul I',
    },
    // Sala Cardio & Functional
    {
      prof: profPopescu,
      slot: getSlot(fitnessId, 1, '14:00'),
      name: 'Pregătire Fizică Generală - Grupa 1',
    },
    {
      prof: profPopescu,
      slot: getSlot(fitnessId, 1, '15:00'),
      name: 'Pregătire Fizică Generală - Grupa 1',
    },
    {
      prof: profPopescu,
      slot: getSlot(fitnessId, 4, '10:00'),
      name: 'Kinetoterapie și Recuperare Funcțională',
    },
    {
      prof: profPopescu,
      slot: getSlot(fitnessId, 4, '11:00'),
      name: 'Kinetoterapie și Recuperare Funcțională',
    },
  ];

  for (const ab of academicData) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO academic_blocks (professor_id, slot_id, course_name, start_date, end_date)
      VALUES ('${ab.prof}'::uuid, '${ab.slot}'::uuid, '${ab.name}', '2026-10-01'::date, '2027-02-15'::date);
    `);
  }

  // 5. REZERVĂRI STUDENȚEȘTI (BOOKINGS)
  console.log('Inserare simulare rezervări studențești pe fiecare teren...');
  const bookingsData = [
    // --- TEREN FOTBAL ---
    {
      id: 'b4000001-aaaa-4b00-8000-000000000001',
      user: leviStudent,
      slot: getSlot(fotbalId, 1, '18:00'),
      date: '2026-11-23',
      status: 'CONFIRMED',
      pin: '8241',
      check_in: null,
    },
    {
      id: 'b4000001-aaaa-4b00-8000-000000000002',
      user: andreiStudent,
      slot: getSlot(fotbalId, 1, '19:00'),
      date: '2026-11-23',
      status: 'CHECKED_IN',
      pin: '3914',
      check_in: '2026-11-23 19:02:15+02',
    },
    {
      id: 'b4000001-aaaa-4b00-8000-000000000003',
      user: vladStudent,
      slot: getSlot(fotbalId, 3, '16:00'),
      date: '2026-11-25',
      status: 'CONFIRMED',
      pin: '7105',
      check_in: null,
    },
    {
      id: 'b4000001-aaaa-4b00-8000-000000000004',
      user: leviStudent,
      slot: getSlot(fotbalId, 5, '18:00'),
      date: '2026-11-27',
      status: 'CONFIRMED',
      pin: '4592',
      check_in: null,
    },
    {
      id: 'b4000001-aaaa-4b00-8000-000000000005',
      user: andreiStudent,
      slot: getSlot(fotbalId, 6, '11:00'),
      date: '2026-11-28',
      status: 'CONFIRMED',
      pin: '6328',
      check_in: null,
    },
    {
      id: 'b4000001-aaaa-4b00-8000-000000000006',
      user: rebecaStudent,
      slot: getSlot(fotbalId, 3, '14:00'),
      date: '2026-11-18', // dată trecută
      status: 'NO_SHOW',
      pin: '5184',
      check_in: null,
    },
    {
      id: 'b4000001-aaaa-4b00-8000-000000000007',
      user: vladStudent,
      slot: getSlot(fotbalId, 1, '20:00'),
      date: '2026-11-16', // dată trecută
      status: 'COMPLETED',
      pin: '1190',
      check_in: '2026-11-16 20:04:12+02',
    },

    // --- TEREN TENIS NR. 2 ---
    {
      id: 'b4000002-bbbb-4b00-8000-000000000001',
      user: ioanaStudent,
      slot: getSlot(tenisId, 1, '16:00'),
      date: '2026-11-23',
      status: 'CONFIRMED',
      pin: '7429',
      check_in: null,
    },
    {
      id: 'b4000002-bbbb-4b00-8000-000000000002',
      user: leviStudent,
      slot: getSlot(tenisId, 2, '17:00'),
      date: '2026-11-24',
      status: 'CONFIRMED',
      pin: '9153',
      check_in: null,
    },
    {
      id: 'b4000002-bbbb-4b00-8000-000000000003',
      user: andreiStudent,
      slot: getSlot(tenisId, 4, '18:00'),
      date: '2026-11-26',
      status: 'CONFIRMED',
      pin: '4310',
      check_in: null,
    },
    {
      id: 'b4000002-bbbb-4b00-8000-000000000004',
      user: rebecaStudent,
      slot: getSlot(tenisId, 6, '10:00'),
      date: '2026-11-28',
      status: 'CONFIRMED',
      pin: '8841',
      check_in: null,
    },
    {
      id: 'b4000002-bbbb-4b00-8000-000000000005',
      user: vladStudent,
      slot: getSlot(tenisId, 4, '16:00'),
      date: '2026-11-19', // dată trecută
      status: 'CANCELLED_STUDENT',
      pin: '2850',
      check_in: null,
    },
    {
      id: 'b4000002-bbbb-4b00-8000-000000000006',
      user: ioanaStudent,
      slot: getSlot(tenisId, 6, '12:00'),
      date: '2026-11-21', // dată trecută
      status: 'COMPLETED',
      pin: '3312',
      check_in: '2026-11-21 12:03:40+02',
    },

    // --- BAZIN DIDACTIC INOT (Multi-Capacity) ---
    {
      id: 'b4000003-cccc-4b00-8000-000000000001',
      user: leviStudent,
      slot: getSlot(bazinId, 1, '12:00'),
      date: '2026-11-23',
      status: 'CONFIRMED',
      pin: '7392',
      check_in: null,
    },
    {
      id: 'b4000003-cccc-4b00-8000-000000000002',
      user: rebecaStudent,
      slot: getSlot(bazinId, 1, '12:00'),
      date: '2026-11-23',
      status: 'CONFIRMED',
      pin: '4820',
      check_in: null,
    },
    {
      id: 'b4000003-cccc-4b00-8000-000000000003',
      user: andreiStudent,
      slot: getSlot(bazinId, 1, '12:00'),
      date: '2026-11-23',
      status: 'CONFIRMED',
      pin: '6531',
      check_in: null,
    },
    {
      id: 'b4000003-cccc-4b00-8000-000000000004',
      user: ioanaStudent,
      slot: getSlot(bazinId, 1, '12:00'),
      date: '2026-11-23',
      status: 'CHECKED_IN',
      pin: '2198',
      check_in: '2026-11-23 12:04:10+02',
    },
    {
      id: 'b4000003-cccc-4b00-8000-000000000005',
      user: vladStudent,
      slot: getSlot(bazinId, 2, '18:00'),
      date: '2026-11-24',
      status: 'CONFIRMED',
      pin: '8402',
      check_in: null,
    },
    {
      id: 'b4000003-cccc-4b00-8000-000000000006',
      user: ioanaStudent,
      slot: getSlot(bazinId, 2, '18:00'),
      date: '2026-11-24',
      status: 'CONFIRMED',
      pin: '3741',
      check_in: null,
    },
    {
      id: 'b4000003-cccc-4b00-8000-000000000007',
      user: andreiStudent,
      slot: getSlot(bazinId, 4, '19:00'),
      date: '2026-11-26',
      status: 'CONFIRMED',
      pin: '9021',
      check_in: null,
    },
    {
      id: 'b4000003-cccc-4b00-8000-000000000008',
      user: rebecaStudent,
      slot: getSlot(bazinId, 4, '19:00'),
      date: '2026-11-26',
      status: 'CONFIRMED',
      pin: '1456',
      check_in: null,
    },
    {
      id: 'b4000003-cccc-4b00-8000-000000000009',
      user: vladStudent,
      slot: getSlot(bazinId, 2, '14:00'),
      date: '2026-11-17', // dată trecută
      status: 'NO_SHOW',
      pin: '5901',
      check_in: null,
    },

    // --- SALA CARDIO & FUNCTIONAL (Multi-Capacity) ---
    {
      id: 'b4000004-dddd-4b00-8000-000000000001',
      user: andreiStudent,
      slot: getSlot(fitnessId, 1, '16:00'),
      date: '2026-11-23',
      status: 'CONFIRMED',
      pin: '9318',
      check_in: null,
    },
    {
      id: 'b4000004-dddd-4b00-8000-000000000002',
      user: vladStudent,
      slot: getSlot(fitnessId, 1, '16:00'),
      date: '2026-11-23',
      status: 'CHECKED_IN',
      pin: '5521',
      check_in: '2026-11-23 16:02:30+02',
    },
    {
      id: 'b4000004-dddd-4b00-8000-000000000003',
      user: leviStudent,
      slot: getSlot(fitnessId, 1, '16:00'),
      date: '2026-11-23',
      status: 'CONFIRMED',
      pin: '1984',
      check_in: null,
    },
    {
      id: 'b4000004-dddd-4b00-8000-000000000004',
      user: rebecaStudent,
      slot: getSlot(fitnessId, 2, '16:00'),
      date: '2026-11-24',
      status: 'CONFIRMED',
      pin: '6643',
      check_in: null,
    },
    {
      id: 'b4000004-dddd-4b00-8000-000000000005',
      user: ioanaStudent,
      slot: getSlot(fitnessId, 2, '16:00'),
      date: '2026-11-24',
      status: 'CONFIRMED',
      pin: '7712',
      check_in: null,
    },
    {
      id: 'b4000004-dddd-4b00-8000-000000000006',
      user: leviStudent,
      slot: getSlot(fitnessId, 3, '18:00'),
      date: '2026-11-25',
      status: 'CONFIRMED',
      pin: '4129',
      check_in: null,
    },
    {
      id: 'b4000004-dddd-4b00-8000-000000000007',
      user: andreiStudent,
      slot: getSlot(fitnessId, 3, '18:00'),
      date: '2026-11-25',
      status: 'CONFIRMED',
      pin: '8890',
      check_in: null,
    },
    {
      id: 'b4000004-dddd-4b00-8000-000000000008',
      user: ioanaStudent,
      slot: getSlot(fitnessId, 5, '17:00'),
      date: '2026-11-27',
      status: 'CONFIRMED',
      pin: '5619',
      check_in: null,
    },
  ];

  for (const b of bookingsData) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO bookings (id, user_id, slot_id, booking_date, status, pin_code, check_in_at)
      VALUES (
        '${b.id}'::uuid,
        '${b.user}'::uuid,
        '${b.slot}'::uuid,
        '${b.date}'::date,
        '${b.status}',
        '${b.pin}',
        ${b.check_in ? `'${b.check_in}'::timestamptz` : 'NULL'}
      );
    `);
  }

  // 6. LISTE DE AȘTEPTARE (WAITLIST ENTRIES)
  console.log('Inserare înscrieri în lista de așteptare (Waitlist)...');
  const waitlistData = [
    {
      user: ioanaStudent,
      slot: getSlot(fotbalId, 5, '18:00'),
      date: '2026-11-27',
      position: 1,
      status: 'WAITING',
    },
    {
      user: vladStudent,
      slot: getSlot(fotbalId, 5, '18:00'),
      date: '2026-11-27',
      position: 2,
      status: 'WAITING',
    },
    {
      user: vladStudent,
      slot: getSlot(tenisId, 4, '18:00'),
      date: '2026-11-26',
      position: 1,
      status: 'WAITING',
    },
    {
      user: leviStudent,
      slot: getSlot(bazinId, 1, '13:00'),
      date: '2026-11-23',
      position: 1,
      status: 'WAITING',
    },
  ];

  for (const w of waitlistData) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO waitlist_entries (user_id, slot_id, booking_date, position, status)
      VALUES (
        '${w.user}'::uuid,
        '${w.slot}'::uuid,
        '${w.date}'::date,
        ${w.position},
        '${w.status}'
      );
    `);
  }

  // 7. PENALIZĂRI PENTRU NO-SHOW (PENALTIES)
  console.log('Inserare penalizări active asociate rezervărilor no-show...');
  const penaltiesData = [
    {
      user: rebecaStudent,
      booking: 'b4000001-aaaa-4b00-8000-000000000006',
      reason: 'Neprezentare la slotul rezervat (lipsă check-in la recepție)',
      strike_date: '2026-11-18 14:15:00+02',
      expires_at: '2026-12-18 14:15:00+02',
    },
    {
      user: vladStudent,
      booking: 'b4000003-cccc-4b00-8000-000000000009',
      reason: 'Lipsă check-in recepție în primele 15 minute de la începerea slotului',
      strike_date: '2026-11-17 14:15:00+02',
      expires_at: '2026-12-17 14:15:00+02',
    },
  ];

  for (const p of penaltiesData) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO penalties (user_id, booking_id, reason, strike_date, expires_at)
      VALUES (
        '${p.user}'::uuid,
        '${p.booking}'::uuid,
        '${p.reason}',
        '${p.strike_date}'::timestamptz,
        '${p.expires_at}'::timestamptz
      );
    `);
  }

  console.log('--- Populare simulare finalizată cu succes! ---');
}

runSeed()
  .catch((e) => {
    console.error('EROARE la popularea simulării:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
