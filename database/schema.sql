-- Database Schema for Smart Timetable Optimization System
-- Compatible with SQLite (node:sqlite) with multi-branch, multi-semester & real-time sync support

CREATE TABLE IF NOT EXISTS student_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(50) NOT NULL,
    students INT NOT NULL CHECK (students > 0),
    branch VARCHAR(50) NOT NULL DEFAULT 'ISE',
    semester VARCHAR(50) NOT NULL DEFAULT 'Odd Semester',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(name, branch, semester)
);

CREATE TABLE IF NOT EXISTS teachers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL,
    subject VARCHAR(100) NOT NULL,
    availability VARCHAR(255) NOT NULL,
    branch VARCHAR(50) NOT NULL DEFAULT 'ISE',
    semester VARCHAR(50) NOT NULL DEFAULT 'Odd Semester',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL,
    teacher VARCHAR(100) NOT NULL,
    periods_per_week INT NOT NULL CHECK (periods_per_week > 0),
    group_name VARCHAR(50) NOT NULL,
    room_type VARCHAR(50) NOT NULL,
    branch VARCHAR(50) NOT NULL DEFAULT 'ISE',
    semester VARCHAR(50) NOT NULL DEFAULT 'Odd Semester',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(50) NOT NULL UNIQUE,
    capacity INT NOT NULL CHECK (capacity > 0),
    type VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS academic_calendar (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    holiday_date DATE NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    type VARCHAR(50) DEFAULT 'Holiday',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key VARCHAR(120) PRIMARY KEY,
    value VARCHAR(255) NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS timetables (
    scope_key VARCHAR(120) PRIMARY KEY,
    branch VARCHAR(50) NOT NULL,
    semester VARCHAR(50) NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sync_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    version INTEGER NOT NULL DEFAULT 1,
    last_event VARCHAR(120) DEFAULT 'init',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
