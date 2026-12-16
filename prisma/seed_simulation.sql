-- ==============================================================================
-- CAMPUS SPORTS BOOKING – USV (UNIVERSITATEA ȘTEFAN CEL MARE DIN SUCEAVA)
-- SCRIPT SQL DE SIMULARE COMPLETĂ PENTRU SUPABASE (SQL EDITOR)
-- ==============================================================================
-- Tabele acoperite: users, facilities, time_slots, academic_blocks,
--                  bookings, waitlist_entries, penalties.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. UTILIZATORI INSTITUȚIONALI USV (STUDENȚI, PROFESORI, ADMIN)
-- ------------------------------------------------------------------------------
-- NOTĂ DEMO: Toate conturile de mai jos folosesc hash bcrypt (cost 10) pentru parola demo "test123".
INSERT INTO users (id, email, password_hash, full_name, role, registration_number, department, academic_rank)
VALUES
    ('9a1b2c3d-1111-4a2b-8c3d-000000000001', 'levi.clipa@student.usv.ro', '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC', 'Clipa Levi Evelin', 'STUDENT', '3142A01', 'Calculatoare și Tehnologia Informației', NULL),
    ('9a1b2c3d-2222-4a2b-8c3d-000000000002', 'rebeca.hutu@student.usv.ro', '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC', 'Hutu Rebeca Erica', 'STUDENT', '3142A02', 'Calculatoare și Tehnologia Informației', NULL),
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', 'mihai.popescu@usv.ro', '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC', 'Conf. dr. Mihai Popescu', 'PROFESSOR', NULL, 'Educație Fizică și Sport', 'Conferențiar'),
    ('9a1b2c3d-4444-4a2b-8c3d-000000000004', 'admin.complex@usv.ro', '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC', 'Recepție Complex Sportiv USV', 'ADMIN', NULL, 'Administrație Campus', NULL),
    ('9a1b2c3d-5555-4a2b-8c3d-000000000005', 'andrei.suciu@student.usv.ro', '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC', 'Suciu Andrei Nicolae', 'STUDENT', '3142A03', 'Inginerie Electronică și Telecomunicații', NULL),
    ('9a1b2c3d-6666-4a2b-8c3d-000000000006', 'ioana.morar@student.usv.ro', '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC', 'Morar Ioana Camelia', 'STUDENT', '3142A04', 'Educație Fizică și Sport', NULL),
    ('9a1b2c3d-7777-4a2b-8c3d-000000000007', 'vlad.tudor@student.usv.ro', '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC', 'Tudor Vlad Gabriel', 'STUDENT', '3142A05', 'Științe Economice și Administrație Publică', NULL),
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', 'elena.rusu@usv.ro', '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC', 'Conf. dr. Elena Rusu', 'PROFESSOR', NULL, 'Educație Fizică și Sport', 'Conferențiar')
ON CONFLICT (email) DO UPDATE SET
    password_hash = EXCLUDED.password_hash,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    department = EXCLUDED.department,
    academic_rank = EXCLUDED.academic_rank;

-- ------------------------------------------------------------------------------
-- 2. FACILITĂȚI SPORTIVE USV
-- ------------------------------------------------------------------------------
INSERT INTO facilities (id, name, type, max_capacity, is_exclusive)
VALUES
    ('f1000001-aaaa-4b00-8000-000000000001', 'Teren Sintetic Fotbal 2', 'FOOTBALL', 1, true),
    ('f1000002-aaaa-4b00-8000-000000000002', 'Teren Tenis Nr. 2', 'TENNIS', 1, true),
    ('f1000003-aaaa-4b00-8000-000000000003', 'Bazin Didactic Inot', 'POOL', 15, false),
    ('f1000004-aaaa-4b00-8000-000000000004', 'Sala Cardio & Functional', 'FITNESS', 20, false)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    type = EXCLUDED.type,
    max_capacity = EXCLUDED.max_capacity,
    is_exclusive = EXCLUDED.is_exclusive;

-- ------------------------------------------------------------------------------
-- 3. CURĂȚARE DATE OPERAȚIONALE PENTRU RE-RULARE CURATĂ
-- ------------------------------------------------------------------------------
DELETE FROM penalties;
DELETE FROM waitlist_entries;
DELETE FROM bookings;
DELETE FROM academic_blocks;

-- ------------------------------------------------------------------------------
-- 4. GENERARE ORAR TIME_SLOTS (4 Facilități x 7 Zile x 13 Ore = 364 Sloturi)
-- ------------------------------------------------------------------------------
INSERT INTO time_slots (id, facility_id, day_of_week, start_time, end_time)
SELECT
    uuid_generate_v4(),
    f.id,
    d.day_num,
    h.s_time::time,
    h.e_time::time
FROM facilities f
CROSS JOIN (
    SELECT unnest(ARRAY[1, 2, 3, 4, 5, 6, 7]) AS day_num
) d
CROSS JOIN (
    VALUES
        ('08:00:00', '09:00:00'),
        ('09:00:00', '10:00:00'),
        ('10:00:00', '11:00:00'),
        ('11:00:00', '12:00:00'),
        ('12:00:00', '13:00:00'),
        ('13:00:00', '14:00:00'),
        ('14:00:00', '15:00:00'),
        ('15:00:00', '16:00:00'),
        ('16:00:00', '17:00:00'),
        ('17:00:00', '18:00:00'),
        ('18:00:00', '19:00:00'),
        ('19:00:00', '20:00:00'),
        ('20:00:00', '21:00:00')
) AS h(s_time, e_time)
ON CONFLICT (facility_id, day_of_week, start_time) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 5. BLOCAJE DIDACTICE UNIVERSITARE (ACADEMIC BLOCKS)
-- ------------------------------------------------------------------------------
-- Teren Fotbal
INSERT INTO academic_blocks (professor_id, slot_id, course_name, start_date, end_date)
VALUES
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 2 AND start_time = '10:00:00'), 'Educație Fizică - Fotbal FIESC Anul I', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 2 AND start_time = '11:00:00'), 'Educație Fizică - Fotbal FIESC Anul I', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 4 AND start_time = '14:00:00'), 'Campionat Universitar Fotbal USV', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 4 AND start_time = '15:00:00'), 'Campionat Universitar Fotbal USV', '2026-10-01', '2027-02-15');

-- Teren Tenis
INSERT INTO academic_blocks (professor_id, slot_id, course_name, start_date, end_date)
VALUES
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 3 AND start_time = '09:00:00'), 'Metodica Tenisului de Câmp - FEFS', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 3 AND start_time = '10:00:00'), 'Metodica Tenisului de Câmp - FEFS', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 5 AND start_time = '10:00:00'), 'Antrenament Lot Reprezentativ Tenis USV', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 5 AND start_time = '11:00:00'), 'Antrenament Lot Reprezentativ Tenis USV', '2026-10-01', '2027-02-15');

-- Bazin Didactic Inot
INSERT INTO academic_blocks (professor_id, slot_id, course_name, start_date, end_date)
VALUES
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 1 AND start_time = '08:00:00'), 'Natație Curs Practic - Grupa 1 FIESC', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 1 AND start_time = '09:00:00'), 'Natație Curs Practic - Grupa 1 FIESC', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 3 AND start_time = '08:00:00'), 'Natație Curs Practic - Grupa 2 FEFS', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-8888-4a2b-8c3d-000000000008', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 3 AND start_time = '09:00:00'), 'Natație Curs Practic - Grupa 2 FEFS', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 5 AND start_time = '14:00:00'), 'Pregătire Natație Studenți Anul I', '2026-10-01', '2027-02-15');

-- Sala Cardio & Functional
INSERT INTO academic_blocks (professor_id, slot_id, course_name, start_date, end_date)
VALUES
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 1 AND start_time = '14:00:00'), 'Pregătire Fizică Generală - Grupa 1', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 1 AND start_time = '15:00:00'), 'Pregătire Fizică Generală - Grupa 1', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 4 AND start_time = '10:00:00'), 'Kinetoterapie și Recuperare Funcțională', '2026-10-01', '2027-02-15'),
    ('9a1b2c3d-3333-4a2b-8c3d-000000000003', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 4 AND start_time = '11:00:00'), 'Kinetoterapie și Recuperare Funcțională', '2026-10-01', '2027-02-15');

-- ------------------------------------------------------------------------------
-- 6. REZERVĂRI STUDENȚEȘTI (BOOKINGS)
-- ------------------------------------------------------------------------------
-- TEREN SINTETIC FOTBAL 2
INSERT INTO bookings (id, user_id, slot_id, booking_date, status, pin_code, check_in_at)
VALUES
    ('b4000001-aaaa-4b00-8000-000000000001', '9a1b2c3d-1111-4a2b-8c3d-000000000001', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 1 AND start_time = '18:00:00'), '2026-11-23', 'CONFIRMED', '8241', NULL),
    ('b4000001-aaaa-4b00-8000-000000000002', '9a1b2c3d-5555-4a2b-8c3d-000000000005', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 1 AND start_time = '19:00:00'), '2026-11-23', 'CHECKED_IN', '3914', '2026-11-23 19:02:15+02'),
    ('b4000001-aaaa-4b00-8000-000000000003', '9a1b2c3d-7777-4a2b-8c3d-000000000007', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 3 AND start_time = '16:00:00'), '2026-11-25', 'CONFIRMED', '7105', NULL),
    ('b4000001-aaaa-4b00-8000-000000000004', '9a1b2c3d-1111-4a2b-8c3d-000000000001', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 5 AND start_time = '18:00:00'), '2026-11-27', 'CONFIRMED', '4592', NULL),
    ('b4000001-aaaa-4b00-8000-000000000005', '9a1b2c3d-5555-4a2b-8c3d-000000000005', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 6 AND start_time = '11:00:00'), '2026-11-28', 'CONFIRMED', '6328', NULL),
    ('b4000001-aaaa-4b00-8000-000000000006', '9a1b2c3d-2222-4a2b-8c3d-000000000002', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 3 AND start_time = '14:00:00'), '2026-11-18', 'NO_SHOW', '5184', NULL),
    ('b4000001-aaaa-4b00-8000-000000000007', '9a1b2c3d-7777-4a2b-8c3d-000000000007', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 1 AND start_time = '20:00:00'), '2026-11-16', 'COMPLETED', '1190', '2026-11-16 20:04:12+02');

-- TEREN TENIS NR. 2
INSERT INTO bookings (id, user_id, slot_id, booking_date, status, pin_code, check_in_at)
VALUES
    ('b4000002-bbbb-4b00-8000-000000000001', '9a1b2c3d-6666-4a2b-8c3d-000000000006', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 1 AND start_time = '16:00:00'), '2026-11-23', 'CONFIRMED', '7429', NULL),
    ('b4000002-bbbb-4b00-8000-000000000002', '9a1b2c3d-1111-4a2b-8c3d-000000000001', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 2 AND start_time = '17:00:00'), '2026-11-24', 'CONFIRMED', '9153', NULL),
    ('b4000002-bbbb-4b00-8000-000000000003', '9a1b2c3d-5555-4a2b-8c3d-000000000005', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 4 AND start_time = '18:00:00'), '2026-11-26', 'CONFIRMED', '4310', NULL),
    ('b4000002-bbbb-4b00-8000-000000000004', '9a1b2c3d-2222-4a2b-8c3d-000000000002', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 6 AND start_time = '10:00:00'), '2026-11-28', 'CONFIRMED', '8841', NULL),
    ('b4000002-bbbb-4b00-8000-000000000005', '9a1b2c3d-7777-4a2b-8c3d-000000000007', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 4 AND start_time = '16:00:00'), '2026-11-19', 'CANCELLED_STUDENT', '2850', NULL),
    ('b4000002-bbbb-4b00-8000-000000000006', '9a1b2c3d-6666-4a2b-8c3d-000000000006', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 6 AND start_time = '12:00:00'), '2026-11-21', 'COMPLETED', '3312', '2026-11-21 12:03:40+02');

-- BAZIN DIDACTIC INOT (Rezervări concurente)
INSERT INTO bookings (id, user_id, slot_id, booking_date, status, pin_code, check_in_at)
VALUES
    ('b4000003-cccc-4b00-8000-000000000001', '9a1b2c3d-1111-4a2b-8c3d-000000000001', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 1 AND start_time = '12:00:00'), '2026-11-23', 'CONFIRMED', '7392', NULL),
    ('b4000003-cccc-4b00-8000-000000000002', '9a1b2c3d-2222-4a2b-8c3d-000000000002', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 1 AND start_time = '12:00:00'), '2026-11-23', 'CONFIRMED', '4820', NULL),
    ('b4000003-cccc-4b00-8000-000000000003', '9a1b2c3d-5555-4a2b-8c3d-000000000005', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 1 AND start_time = '12:00:00'), '2026-11-23', 'CONFIRMED', '6531', NULL),
    ('b4000003-cccc-4b00-8000-000000000004', '9a1b2c3d-6666-4a2b-8c3d-000000000006', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 1 AND start_time = '12:00:00'), '2026-11-23', 'CHECKED_IN', '2198', '2026-11-23 12:04:10+02'),
    ('b4000003-cccc-4b00-8000-000000000005', '9a1b2c3d-7777-4a2b-8c3d-000000000007', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 2 AND start_time = '18:00:00'), '2026-11-24', 'CONFIRMED', '8402', NULL),
    ('b4000003-cccc-4b00-8000-000000000006', '9a1b2c3d-6666-4a2b-8c3d-000000000006', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 2 AND start_time = '18:00:00'), '2026-11-24', 'CONFIRMED', '3741', NULL),
    ('b4000003-cccc-4b00-8000-000000000007', '9a1b2c3d-5555-4a2b-8c3d-000000000005', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 4 AND start_time = '19:00:00'), '2026-11-26', 'CONFIRMED', '9021', NULL),
    ('b4000003-cccc-4b00-8000-000000000008', '9a1b2c3d-2222-4a2b-8c3d-000000000002', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 4 AND start_time = '19:00:00'), '2026-11-26', 'CONFIRMED', '1456', NULL),
    ('b4000003-cccc-4b00-8000-000000000009', '9a1b2c3d-7777-4a2b-8c3d-000000000007', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 2 AND start_time = '14:00:00'), '2026-11-17', 'NO_SHOW', '5901', NULL);

-- SALA CARDIO & FUNCTIONAL (Rezervări concurente)
INSERT INTO bookings (id, user_id, slot_id, booking_date, status, pin_code, check_in_at)
VALUES
    ('b4000004-dddd-4b00-8000-000000000001', '9a1b2c3d-5555-4a2b-8c3d-000000000005', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 1 AND start_time = '16:00:00'), '2026-11-23', 'CONFIRMED', '9318', NULL),
    ('b4000004-dddd-4b00-8000-000000000002', '9a1b2c3d-7777-4a2b-8c3d-000000000007', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 1 AND start_time = '16:00:00'), '2026-11-23', 'CHECKED_IN', '5521', '2026-11-23 16:02:30+02'),
    ('b4000004-dddd-4b00-8000-000000000003', '9a1b2c3d-1111-4a2b-8c3d-000000000001', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 1 AND start_time = '16:00:00'), '2026-11-23', 'CONFIRMED', '1984', NULL),
    ('b4000004-dddd-4b00-8000-000000000004', '9a1b2c3d-2222-4a2b-8c3d-000000000002', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 2 AND start_time = '16:00:00'), '2026-11-24', 'CONFIRMED', '6643', NULL),
    ('b4000004-dddd-4b00-8000-000000000005', '9a1b2c3d-6666-4a2b-8c3d-000000000006', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 2 AND start_time = '16:00:00'), '2026-11-24', 'CONFIRMED', '7712', NULL),
    ('b4000004-dddd-4b00-8000-000000000006', '9a1b2c3d-1111-4a2b-8c3d-000000000001', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 3 AND start_time = '18:00:00'), '2026-11-25', 'CONFIRMED', '4129', NULL),
    ('b4000004-dddd-4b00-8000-000000000007', '9a1b2c3d-5555-4a2b-8c3d-000000000005', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 3 AND start_time = '18:00:00'), '2026-11-25', 'CONFIRMED', '8890', NULL),
    ('b4000004-dddd-4b00-8000-000000000008', '9a1b2c3d-6666-4a2b-8c3d-000000000006', (SELECT id FROM time_slots WHERE facility_id = 'f1000004-aaaa-4b00-8000-000000000004' AND day_of_week = 5 AND start_time = '17:00:00'), '2026-11-27', 'CONFIRMED', '5619', NULL);

-- ------------------------------------------------------------------------------
-- 7. LISTE DE AȘTEPTARE (WAITLIST ENTRIES)
-- ------------------------------------------------------------------------------
INSERT INTO waitlist_entries (user_id, slot_id, booking_date, position, status)
VALUES
    ('9a1b2c3d-6666-4a2b-8c3d-000000000006', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 5 AND start_time = '18:00:00'), '2026-11-27', 1, 'WAITING'),
    ('9a1b2c3d-7777-4a2b-8c3d-000000000007', (SELECT id FROM time_slots WHERE facility_id = 'f1000001-aaaa-4b00-8000-000000000001' AND day_of_week = 5 AND start_time = '18:00:00'), '2026-11-27', 2, 'WAITING'),
    ('9a1b2c3d-7777-4a2b-8c3d-000000000007', (SELECT id FROM time_slots WHERE facility_id = 'f1000002-aaaa-4b00-8000-000000000002' AND day_of_week = 4 AND start_time = '18:00:00'), '2026-11-26', 1, 'WAITING'),
    ('9a1b2c3d-1111-4a2b-8c3d-000000000001', (SELECT id FROM time_slots WHERE facility_id = 'f1000003-aaaa-4b00-8000-000000000003' AND day_of_week = 1 AND start_time = '13:00:00'), '2026-11-23', 1, 'WAITING');

-- ------------------------------------------------------------------------------
-- 8. PENALIZĂRI ACTIVE PENTRU NO-SHOW (PENALTIES)
-- ------------------------------------------------------------------------------
INSERT INTO penalties (user_id, booking_id, reason, strike_date, expires_at)
VALUES
    (
        '9a1b2c3d-2222-4a2b-8c3d-000000000002',
        'b4000001-aaaa-4b00-8000-000000000006',
        'Neprezentare la slotul rezervat (lipsă check-in la recepție)',
        '2026-11-18 14:15:00+02'::timestamptz,
        '2026-12-18 14:15:00+02'::timestamptz
    ),
    (
        '9a1b2c3d-7777-4a2b-8c3d-000000000007',
        'b4000003-cccc-4b00-8000-000000000009',
        'Lipsă check-in recepție în primele 15 minute de la începerea slotului',
        '2026-11-17 14:15:00+02'::timestamptz,
        '2026-12-17 14:15:00+02'::timestamptz
    );
