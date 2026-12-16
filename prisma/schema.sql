CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (
        role IN (
            'STUDENT',
            'PROFESSOR',
            'ADMIN'
        )
    ),
    registration_number VARCHAR(20) NULL,
    department VARCHAR(100) NULL,
    academic_rank VARCHAR(50) NULL,
    is_suspended_until TIMESTAMP
    WITH
        TIME ZONE NULL,
        created_at TIMESTAMP
    WITH
        TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE facilities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    name VARCHAR(100) NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (
        type IN (
            'FOOTBALL',
            'TENNIS',
            'POOL',
            'FITNESS'
        )
    ),
    max_capacity INT NOT NULL DEFAULT 1,
    is_exclusive BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP
    WITH
        TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE time_slots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    facility_id UUID NOT NULL REFERENCES facilities (id) ON DELETE CASCADE,
    day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    CONSTRAINT uq_facility_slot UNIQUE (
        facility_id,
        day_of_week,
        start_time
    )
);

CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    slot_id UUID NOT NULL REFERENCES time_slots (id) ON DELETE CASCADE,
    booking_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' CHECK (
        status IN (
            'CONFIRMED',
            'CHECKED_IN',
            'COMPLETED',
            'NO_SHOW',
            'CANCELLED_STUDENT',
            'CANCELLED_ADMIN'
        )
    ),
    pin_code VARCHAR(4) NOT NULL,
    check_in_at TIMESTAMP
    WITH
        TIME ZONE NULL,
        created_at TIMESTAMP
    WITH
        TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_user_slot_booking UNIQUE (
            user_id,
            slot_id,
            booking_date
        )
);

CREATE TABLE waitlist_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    slot_id UUID NOT NULL REFERENCES time_slots (id) ON DELETE CASCADE,
    booking_date DATE NOT NULL,
    position INT NOT NULL CHECK (position > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'WAITING' CHECK (
        status IN (
            'WAITING',
            'NOTIFIED',
            'EXPIRED',
            'CONVERTED'
        )
    ),
    created_at TIMESTAMP
    WITH
        TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_user_slot_waitlist UNIQUE (
            user_id,
            slot_id,
            booking_date
        )
);

CREATE TABLE penalties (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    booking_id UUID NOT NULL UNIQUE REFERENCES bookings (id) ON DELETE CASCADE,
    strike_date TIMESTAMP
    WITH
        TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP
    WITH
        TIME ZONE NOT NULL,
        reason VARCHAR(255) NOT NULL DEFAULT 'Lipsa check-in receptie in primele 15 minute'
);

CREATE TABLE academic_blocks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    professor_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    slot_id UUID NOT NULL REFERENCES time_slots (id) ON DELETE CASCADE,
    course_name VARCHAR(100) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    CONSTRAINT chk_academic_dates CHECK (end_date >= start_date)
);

CREATE INDEX idx_bookings_user_active ON bookings (user_id, status)
WHERE
    status = 'CONFIRMED';

CREATE INDEX idx_bookings_slot_lookup ON bookings (slot_id, booking_date, status);

CREATE INDEX idx_penalties_active ON penalties (user_id, expires_at);

CREATE INDEX idx_waitlist_order ON waitlist_entries (
    slot_id,
    booking_date,
    position
);

CREATE INDEX idx_academic_active ON academic_blocks (slot_id, start_date, end_date);

CREATE INDEX IF NOT EXISTS idx_academic_blocks_professor_id ON academic_blocks (professor_id);

-- Row Level Security (accesul aplicatiei se face exclusiv prin backend Prisma / rol postgres)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE time_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE waitlist_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE penalties ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_blocks ENABLE ROW LEVEL SECURITY;

-- v1.0: Blocaje de mentenanta si notificari (KAN-28, KAN-29, KAN-30..32)
CREATE TABLE IF NOT EXISTS maintenance_blocks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    facility_id UUID NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason VARCHAR(200) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    start_time TIME NOT NULL DEFAULT '08:00:00',
    end_time TIME NOT NULL DEFAULT '21:00:00',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT chk_maintenance_dates CHECK (end_date >= start_date),
    CONSTRAINT chk_maintenance_times CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_maintenance_facility_dates
    ON maintenance_blocks (facility_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_maintenance_created_by
    ON maintenance_blocks (created_by);
ALTER TABLE maintenance_blocks ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    booking_id UUID NULL REFERENCES bookings(id) ON DELETE SET NULL,
    type VARCHAR(40) NOT NULL CHECK (type IN (
        'BOOKING_CONFIRMED',
        'BOOKING_CANCELLED',
        'WAITLIST_PROMOTED',
        'NO_SHOW_PENALTY',
        'BOOKING_REMINDER_2H',
        'MAINTENANCE_CANCELLED'
    )),
    title VARCHAR(140) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
    ON notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_booking_id
    ON notifications (booking_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_reminder_once
    ON notifications (booking_id, type)
    WHERE booking_id IS NOT NULL AND type = 'BOOKING_REMINDER_2H';
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
