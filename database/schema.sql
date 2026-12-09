-- ======================================================
-- Smart Timetable Optimizer - Database Schema
-- Compatible with SQLite, MySQL, and PostgreSQL
-- ======================================================

CREATE TABLE IF NOT EXISTS student_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(50) NOT NULL UNIQUE,
    students INT NOT NULL CHECK (students > 0),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teachers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL,
    subject VARCHAR(100) NOT NULL,
    availability VARCHAR(255) NOT NULL, -- e.g. "Mon,Tue,Wed"
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL,
    teacher VARCHAR(100) NOT NULL,
    periods_per_week INT NOT NULL CHECK (periods_per_week > 0),
    group_name VARCHAR(50) NOT NULL,
    room_type VARCHAR(50) NOT NULL, -- "CLASSROOM" or "LAB"
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(50) NOT NULL UNIQUE,
    capacity INT NOT NULL CHECK (capacity > 0),
    room_type VARCHAR(50) NOT NULL, -- "CLASSROOM" or "LAB"
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS academic_calendar (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    holiday_date VARCHAR(20) NOT NULL UNIQUE, -- YYYY-MM-DD
    holiday_name VARCHAR(100) NOT NULL,
    holiday_type VARCHAR(100) NOT NULL DEFAULT 'Public Holiday',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key VARCHAR(50) PRIMARY KEY,
    value VARCHAR(255) NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
