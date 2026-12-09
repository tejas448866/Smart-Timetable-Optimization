/**
 * Smart Timetable Optimizer - Production REST API Server
 * Connects Frontend, Database, and Optimization Engine.
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./db');
const { runNativeOptimization } = require('./nativeBridge');

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS for all origins
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging in development
app.use((req, res, next) => {
    if (process.env.NODE_ENV !== 'test') {
        console.log(`[API] ${req.method} ${req.url}`);
    }
    next();
});

// Cache for latest generated timetable in memory
let latestTimetable = null;

// ==========================================
// HEALTH CHECK
// ==========================================
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'Smart Timetable Optimizer API',
        uptime: process.uptime(),
        database: 'connected (SQLite node:sqlite)',
        timestamp: new Date().toISOString()
    });
});

// ==========================================
// GROUPS API
// ==========================================
app.get('/api/groups', (req, res) => {
    try {
        const groups = db.getGroups();
        res.json({ success: true, count: groups.length, data: groups });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/groups', (req, res) => {
    try {
        const { name, students } = req.body;
        if (!name || !students) {
            return res.status(400).json({ success: false, error: 'Name and student count are required.' });
        }
        const created = db.addGroup(name, students);
        res.status(201).json({ success: true, message: 'Group added successfully', data: created });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/groups/:id', (req, res) => {
    try {
        db.deleteGroup(req.params.id);
        res.json({ success: true, message: 'Group deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ==========================================
// TEACHERS API
// ==========================================
app.get('/api/teachers', (req, res) => {
    try {
        const teachers = db.getTeachers();
        res.json({ success: true, count: teachers.length, data: teachers });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/teachers', (req, res) => {
    try {
        const { name, subject, availability } = req.body;
        if (!name || !subject || !availability) {
            return res.status(400).json({ success: false, error: 'Name, subject, and availability are required.' });
        }
        const created = db.addTeacher(name, subject, availability);
        res.status(201).json({ success: true, message: 'Teacher added successfully', data: created });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/teachers/:id', (req, res) => {
    try {
        db.deleteTeacher(req.params.id);
        res.json({ success: true, message: 'Teacher deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ==========================================
// SUBJECTS API
// ==========================================
app.get('/api/subjects', (req, res) => {
    try {
        const subjects = db.getSubjects();
        res.json({ success: true, count: subjects.length, data: subjects });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/subjects', (req, res) => {
    try {
        const { name, teacher, periods, group, roomType } = req.body;
        if (!name || !teacher || !periods || !group || !roomType) {
            return res.status(400).json({ success: false, error: 'All subject fields are required.' });
        }
        const created = db.addSubject(name, teacher, periods, group, roomType);
        res.status(201).json({ success: true, message: 'Subject added successfully', data: created });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/subjects/:id', (req, res) => {
    try {
        db.deleteSubject(req.params.id);
        res.json({ success: true, message: 'Subject deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ==========================================
// ROOMS API
// ==========================================
app.get('/api/rooms', (req, res) => {
    try {
        const rooms = db.getRooms();
        res.json({ success: true, count: rooms.length, data: rooms });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/rooms', (req, res) => {
    try {
        const { name, capacity, roomType } = req.body;
        if (!name || !capacity || !roomType) {
            return res.status(400).json({ success: false, error: 'Name, capacity, and room type are required.' });
        }
        const created = db.addRoom(name, capacity, roomType);
        res.status(201).json({ success: true, message: 'Room added successfully', data: created });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/rooms/:id', (req, res) => {
    try {
        db.deleteRoom(req.params.id);
        res.json({ success: true, message: 'Room deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ==========================================
// ACADEMIC CALENDAR & HOLIDAYS API
// ==========================================
app.get('/api/calendar/holidays', (req, res) => {
    try {
        const holidays = db.getHolidays();
        res.json({ success: true, count: holidays.length, data: holidays });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/calendar/holidays', (req, res) => {
    try {
        const { date, name, type } = req.body;
        if (!date || !name) {
            return res.status(400).json({ success: false, error: 'Date and holiday name are required.' });
        }
        const created = db.addHoliday(date, name, type || 'Public Holiday');
        res.status(201).json({ success: true, message: 'Holiday added successfully', data: created });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/calendar/holidays/:id', (req, res) => {
    try {
        db.deleteHoliday(req.params.id);
        res.json({ success: true, message: 'Holiday deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ==========================================
// SETTINGS API
// ==========================================
app.get('/api/settings', (req, res) => {
    try {
        const settings = db.getSettings();
        res.json({ success: true, data: settings });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/settings', (req, res) => {
    try {
        const { workingDays, periodsPerDay } = req.body;
        if (workingDays !== undefined) db.saveSetting('workingDays', workingDays);
        if (periodsPerDay !== undefined) db.saveSetting('periodsPerDay', periodsPerDay);
        const updated = db.getSettings();
        res.json({ success: true, message: 'Settings saved successfully', data: updated });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ==========================================
// TIMETABLE GENERATION API
// ==========================================
app.post('/api/generate', (req, res) => {
    try {
        // Fetch current dataset from DB
        const groups = db.getGroups();
        const teachers = db.getTeachers();
        const subjects = db.getSubjects();
        const rooms = db.getRooms();
        const settings = db.getSettings();

        // Allow overriding via request body if user sent customized arrays
        const activeGroups = (req.body.groups && req.body.groups.length > 0) ? req.body.groups : groups;
        const activeTeachers = (req.body.teachers && req.body.teachers.length > 0) ? req.body.teachers : teachers;
        const activeSubjects = (req.body.subjects && req.body.subjects.length > 0) ? req.body.subjects : subjects;
        const activeRooms = (req.body.rooms && req.body.rooms.length > 0) ? req.body.rooms : rooms;
        const activeSettings = {
            workingDays: req.body.workingDays || settings.workingDays,
            periodsPerDay: req.body.periodsPerDay || settings.periodsPerDay
        };

        const result = runNativeOptimization({
            groups: activeGroups,
            teachers: activeTeachers,
            subjects: activeSubjects,
            rooms: activeRooms,
            settings: activeSettings
        });

        latestTimetable = result;
        res.json(result);
    } catch (err) {
        console.error('[API Error in /api/generate]:', err.message);
        res.status(400).json({ success: false, error: err.message });
    }
});

app.get('/api/timetable/latest', (req, res) => {
    if (!latestTimetable) {
        return res.status(404).json({ success: false, message: 'No timetable generated yet.' });
    }
    res.json(latestTimetable);
});

app.get('/api/timetable/teacher/:name', (req, res) => {
    try {
        const teachers = db.getTeachers();
        const targetName = decodeURIComponent(req.params.name || '').trim().toLowerCase();
        const teacherObj = teachers.find(t => String(t.name).trim().toLowerCase() === targetName);
        if (!teacherObj) {
            return res.status(404).json({ success: false, error: 'Teacher not found.' });
        }

        if (!latestTimetable) {
            const groups = db.getGroups();
            const subjects = db.getSubjects();
            const rooms = db.getRooms();
            const settings = db.getSettings();
            latestTimetable = runNativeOptimization({ groups, teachers, subjects, rooms, settings });
        }

        const entries = (latestTimetable.timetable || []).filter(
            item => String(item.teacher).trim().toLowerCase() === targetName
        );
        res.json({
            success: true,
            teacher: teacherObj,
            totalHours: entries.length,
            timetable: entries
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ==========================================
// RESET DATABASE TO SAMPLE DEFAULTS
// ==========================================
app.post('/api/reset', (req, res) => {
    try {
        db.resetToDefaults();
        latestTimetable = null;
        res.json({ success: true, message: 'Database reset to default seed data successfully.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ==========================================
// STATIC FRONTEND SERVING
// ==========================================
const frontendPath = path.resolve(__dirname, '../../frontend');
app.use(express.static(frontendPath));

// For SPA routing fallback
app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendPath, 'index.html'));
});

// Start Server
if (process.env.NODE_ENV !== 'test') {
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`====================================================`);
        console.log(`🚀 Smart Timetable Optimizer Server running!`);
        console.log(`📡 Local URL:    http://localhost:${PORT}`);
        console.log(`🌐 Network URL:  http://0.0.0.0:${PORT}`);
        console.log(`📁 Frontend:     ${frontendPath}`);
        console.log(`💾 Database:     SQLite (database/timetable.db)`);
        console.log(`====================================================`);
    });
}

module.exports = app;
