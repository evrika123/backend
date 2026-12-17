-- ==============================================================================
-- CAMPUS SPORTS BOOKING - USV (UNIVERSITATEA STEFAN CEL MARE DIN SUCEAVA)
-- SCRIPT SQL DE INITIALIZARE CURATA PENTRU PRODUCTIE (FARA DATE DE TEST)
-- ==============================================================================
-- Contine exclusiv: contul initial ADMIN, cele 4 facilitati sportive si
-- grila standard de 364 intervale orare (08:00 - 21:00, Luni - Duminica).
-- Nu insereaza rezervari, penalizari, liste de asteptare sau conturi de test.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Cont initial Administrator Complex Sportiv USV
-- IMPORTANT: Hash bcrypt demo (cost 10) pentru parola initiala "test123". Schimbati-l inainte de productie!
INSERT INTO users (id, email, password_hash, full_name, role, registration_number, department, academic_rank)
VALUES (
    '9a1b2c3d-4444-4a2b-8c3d-000000000004',
    'admin.complex@usv.ro',
    '$2b$10$K91DqN9VLF.OsJ.ZouA6tu90w6gzIJ2YKIZUSdIVoJA6c.MDGI1TC',
    'Recepție Complex Sportiv USV',
    'ADMIN',
    NULL,
    'Administrație Campus',
    NULL
)
ON CONFLICT (email) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    department = EXCLUDED.department,
    academic_rank = EXCLUDED.academic_rank;

-- 2. Facilitatile sportive de baza ale campusului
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

-- 3. Grila standard de sloturi orare (4 facilitati x 7 zile x 13 ore = 364 sloturi)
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
