/**
 * Database Layer for Smart Timetable Optimizer
 * Uses Node.js native DatabaseSync (node:sqlite) for zero-config, portable persistence.
 */

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.VERCEL
    ? '/tmp/timetable.db'
    : path.resolve(__dirname, '../../database/timetable.db');
const SCHEMA_PATH = path.resolve(__dirname, '../../database/schema.sql');
const SEED_PATH = path.resolve(__dirname, '../../database/seed.sql');

// Ensure database directory exists
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

let db;

function getDb() {
    if (!db) {
        db = new DatabaseSync(DB_PATH);
        initDb();
    }
    return db;
}

function initDb() {
    const database = db;
    // Execute schema
    if (fs.existsSync(SCHEMA_PATH)) {
        const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
        database.exec(schemaSql);
    }

    // Check if initial seed is needed
    const countStmt = database.prepare('SELECT COUNT(*) as count FROM student_groups');
    const result = countStmt.get();
    if (result.count === 0 && fs.existsSync(SEED_PATH)) {
        console.log('[DB] Seeding default academic data...');
        const seedSql = fs.readFileSync(SEED_PATH, 'utf-8');
        database.exec(seedSql);
        console.log('[DB] Seeding completed.');
    }
}

// ----------------- GROUPS -----------------
function getGroups() {
    return getDb().prepare('SELECT id, name, students FROM student_groups ORDER BY name ASC').all();
}

function addGroup(name, students) {
    const stmt = getDb().prepare('INSERT INTO student_groups (name, students) VALUES (?, ?)');
    const result = stmt.run(name.trim(), Number(students));
    return { id: result.lastInsertRowid, name: name.trim(), students: Number(students) };
}

function deleteGroup(identifier) {
    if (typeof identifier === 'number' || !isNaN(Number(identifier))) {
        return getDb().prepare('DELETE FROM student_groups WHERE id = ?').run(Number(identifier));
    }
    return getDb().prepare('DELETE FROM student_groups WHERE name = ?').run(identifier);
}

// ----------------- TEACHERS -----------------
function getTeachers() {
    return getDb().prepare('SELECT id, name, subject, availability FROM teachers ORDER BY name ASC').all();
}

function addTeacher(name, subject, availability) {
    const stmt = getDb().prepare('INSERT INTO teachers (name, subject, availability) VALUES (?, ?, ?)');
    const result = stmt.run(name.trim(), subject.trim(), availability.trim());
    return { id: result.lastInsertRowid, name: name.trim(), subject: subject.trim(), availability: availability.trim() };
}

function deleteTeacher(identifier) {
    if (typeof identifier === 'number' || !isNaN(Number(identifier))) {
        return getDb().prepare('DELETE FROM teachers WHERE id = ?').run(Number(identifier));
    }
    return getDb().prepare('DELETE FROM teachers WHERE name = ?').run(identifier);
}

// ----------------- SUBJECTS -----------------
function getSubjects() {
    const rows = getDb().prepare('SELECT id, name, teacher, periods_per_week, group_name, room_type FROM subjects ORDER BY id ASC').all();
    return rows.map(r => ({
        id: r.id,
        name: r.name,
        teacher: r.teacher,
        periods: r.periods_per_week,
        periods_per_week: r.periods_per_week,
        group: r.group_name,
        group_name: r.group_name,
        roomType: r.room_type,
        room_type: r.room_type
    }));
}

function addSubject(name, teacher, periods, group, roomType) {
    const stmt = getDb().prepare(
        'INSERT INTO subjects (name, teacher, periods_per_week, group_name, room_type) VALUES (?, ?, ?, ?, ?)'
    );
    const result = stmt.run(name.trim(), teacher.trim(), Number(periods), group.trim(), roomType.trim().toUpperCase());
    return {
        id: result.lastInsertRowid,
        name: name.trim(),
        teacher: teacher.trim(),
        periods: Number(periods),
        group: group.trim(),
        roomType: roomType.trim().toUpperCase()
    };
}

function deleteSubject(identifier) {
    if (typeof identifier === 'number' || !isNaN(Number(identifier))) {
        return getDb().prepare('DELETE FROM subjects WHERE id = ?').run(Number(identifier));
    }
    return getDb().prepare('DELETE FROM subjects WHERE name = ?').run(identifier);
}

// ----------------- ROOMS -----------------
function getRooms() {
    const rows = getDb().prepare('SELECT id, name, capacity, room_type FROM rooms ORDER BY name ASC').all();
    return rows.map(r => ({
        id: r.id,
        name: r.name,
        capacity: r.capacity,
        type: r.room_type,
        room_type: r.room_type
    }));
}

function addRoom(name, capacity, roomType) {
    const stmt = getDb().prepare('INSERT INTO rooms (name, capacity, room_type) VALUES (?, ?, ?)');
    const result = stmt.run(name.trim(), Number(capacity), roomType.trim().toUpperCase());
    return {
        id: result.lastInsertRowid,
        name: name.trim(),
        capacity: Number(capacity),
        type: roomType.trim().toUpperCase()
    };
}

function deleteRoom(identifier) {
    if (typeof identifier === 'number' || !isNaN(Number(identifier))) {
        return getDb().prepare('DELETE FROM rooms WHERE id = ?').run(Number(identifier));
    }
    return getDb().prepare('DELETE FROM rooms WHERE name = ?').run(identifier);
}

// ----------------- ACADEMIC CALENDAR -----------------
function getHolidays() {
    return getDb().prepare('SELECT id, holiday_date as date, holiday_name as name, holiday_type as type FROM academic_calendar ORDER BY holiday_date ASC').all();
}

function addHoliday(date, name, type = 'Public Holiday') {
    const stmt = getDb().prepare('INSERT OR REPLACE INTO academic_calendar (holiday_date, holiday_name, holiday_type) VALUES (?, ?, ?)');
    const result = stmt.run(date.trim(), name.trim(), type.trim());
    return { id: result.lastInsertRowid, date: date.trim(), name: name.trim(), type: type.trim() };
}

function deleteHoliday(identifier) {
    if (typeof identifier === 'number' || (!isNaN(Number(identifier)) && String(identifier).length < 5)) {
        return getDb().prepare('DELETE FROM academic_calendar WHERE id = ?').run(Number(identifier));
    }
    return getDb().prepare('DELETE FROM academic_calendar WHERE holiday_date = ?').run(String(identifier));
}

// ----------------- SETTINGS -----------------
function getSettings() {
    const rows = getDb().prepare('SELECT key, value FROM settings').all();
    const settings = { workingDays: 5, periodsPerDay: 6 };
    rows.forEach(r => {
        if (r.key === 'workingDays') settings.workingDays = Number(r.value);
        if (r.key === 'periodsPerDay') settings.periodsPerDay = Number(r.value);
    });
    return settings;
}

function saveSetting(key, value) {
    const stmt = getDb().prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    return stmt.run(String(key), String(value));
}

function resetToDefaults() {
    const database = getDb();
    database.exec('DELETE FROM student_groups;');
    database.exec('DELETE FROM teachers;');
    database.exec('DELETE FROM subjects;');
    database.exec('DELETE FROM rooms;');
    database.exec('DELETE FROM academic_calendar;');
    database.exec('DELETE FROM settings;');
    const seedSql = fs.readFileSync(SEED_PATH, 'utf-8');
    database.exec(seedSql);
    return true;
}

module.exports = {
    getDb,
    getGroups,
    addGroup,
    deleteGroup,
    getTeachers,
    addTeacher,
    deleteTeacher,
    getSubjects,
    addSubject,
    deleteSubject,
    getRooms,
    addRoom,
    deleteRoom,
    getHolidays,
    addHoliday,
    deleteHoliday,
    getSettings,
    saveSetting,
    resetToDefaults
};
