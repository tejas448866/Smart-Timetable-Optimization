const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const db = require('./db');
const { runNativeOptimization } = require('./nativeBridge');
const { DAYS, optimizeTimetable, validateTimetable } = require('./optimizer');

const app = express();
const PORT = process.env.PORT || 5000;

// Active SSE subscribers for live collaborative sync
const sseClients = new Set();

function broadcastSync(eventLabel, payload = {}) {
    const syncState = db.bumpSyncVersion(eventLabel);
    const message = JSON.stringify({
        event: eventLabel,
        version: syncState.version,
        updatedAt: new Date().toISOString(),
        ...payload
    });
    for (const clientRes of sseClients) {
        try {
            clientRes.write(`event: sync\ndata: ${message}\n\n`);
        } catch {
            sseClients.delete(clientRes);
        }
    }
    return syncState;
}

// Configure CORS cleanly
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

app.use(cors({
    origin: function (origin, callback) {
        if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(null, true);
        }
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '5mb' }));

// Initialize SQLite database on startup
db.getDB();

// Request logging middleware
app.use((req, res, next) => {
    if (req.url !== '/api/events') {
        console.log(`[API] ${req.method} ${req.url}`);
    }
    next();
});

// Serve static frontend files
const frontendPath = path.resolve(__dirname, '../../frontend');
if (fs.existsSync(frontendPath)) {
    app.use(express.static(frontendPath));
}

function getScope(req) {
    const branch = db.normalizeBranch(req.query?.branch ?? req.body?.branch ?? db.DEFAULT_BRANCH);
    const semester = db.normalizeSemester(req.query?.semester ?? req.body?.semester ?? db.DEFAULT_SEMESTER);
    return { branch, semester };
}

/**
 * Collect busy teacher & room slots from OTHER branches running during the SAME semester
 * so teachers who teach multiple branches in the same semester never get double-booked.
 */
function collectExternalBusySlots(targetBranch, targetSemester) {
    const normB = db.normalizeBranch(targetBranch);
    const normS = db.normalizeSemester(targetSemester);
    const allSaved = db.getAllTimetables();
    const busy = [];

    for (const saved of allSaved) {
        if (db.normalizeSemester(saved.semester) !== normS) continue;
        if (db.normalizeBranch(saved.branch) === normB) continue;
        for (const slot of saved.timetable || []) {
            busy.push({
                ...slot,
                branch: saved.branch,
                semester: saved.semester
            });
        }
    }
    return busy;
}

// ================= HEALTH & SYNC STREAMS =================
app.get('/api/health', (req, res) => {
    const { branch, semester } = getScope(req);
    const settings = db.getSettings(branch, semester);
    const syncState = db.getSyncState();
    res.json({
        status: 'ok',
        message: 'Smart Timetable API is running with SQLite persistence and live sync',
        branch,
        semester,
        syncVersion: syncState.version,
        dbStats: {
            groups: db.getGroups({ branch, semester }).length,
            teachers: db.getTeachers({ branch, semester }).length,
            subjects: db.getSubjects({ branch, semester }).length,
            rooms: db.getRooms().length,
            holidays: db.getHolidays().length,
            savedTimetables: db.getAllTimetables().length
        },
        settings
    });
});

app.get('/api/sync', (req, res) => {
    res.json(db.getSyncState());
});

app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const syncState = db.getSyncState();
    res.write(`event: connected\ndata: ${JSON.stringify(syncState)}\n\n`);

    sseClients.add(res);

    const keepAlive = setInterval(() => {
        try {
            res.write(': keepalive\n\n');
        } catch {
            clearInterval(keepAlive);
            sseClients.delete(res);
        }
    }, 25000);

    req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
    });
});

app.get('/api/scopes', (req, res) => {
    try {
        res.json(db.getAvailableScopes());
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ================= STUDENT GROUPS CRUD =================
app.get('/api/groups', (req, res) => {
    try {
        const { branch, semester } = getScope(req);
        res.json({ success: true, branch, semester, data: db.getGroups({ branch, semester }) });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/groups', (req, res) => {
    try {
        const { name, students } = req.body;
        const { branch, semester } = getScope(req);
        if (!name || !students || Number(students) <= 0) {
            return res.status(400).json({ success: false, error: 'Valid group name and positive student count are required.' });
        }
        const safeName = name.trim().toUpperCase();
        const created = db.addGroup(safeName, students, branch, semester);
        const sync = broadcastSync('group_added', { branch, semester, id: created.id });
        res.status(201).json({ success: true, data: created, syncVersion: sync.version });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ success: false, error: 'A student group with that name already exists in this branch & semester.' });
        }
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/groups/:id', (req, res) => {
    try {
        const { name, students, branch, semester } = req.body;
        if (students !== undefined && Number(students) <= 0) {
            return res.status(400).json({ success: false, error: 'Student count must be greater than zero.' });
        }
        const updated = db.updateGroup(req.params.id, { name, students, branch, semester });
        if (!updated) {
            return res.status(404).json({ success: false, error: 'Student group not found.' });
        }
        const sync = broadcastSync('group_updated', { branch: updated.branch, semester: updated.semester, id: updated.id });
        res.json({ success: true, data: updated, syncVersion: sync.version });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ success: false, error: 'Another group with this name already exists in this branch & semester.' });
        }
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/groups/:id', (req, res) => {
    try {
        const existing = db.getGroupById(req.params.id);
        db.deleteGroup(req.params.id);
        const sync = broadcastSync('group_deleted', { branch: existing?.branch, semester: existing?.semester });
        res.json({ success: true, message: 'Group deleted successfully', syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ================= TEACHERS CRUD =================
app.get('/api/teachers', (req, res) => {
    try {
        const { branch, semester } = getScope(req);
        res.json({ success: true, branch, semester, data: db.getTeachers({ branch, semester }) });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/teachers', (req, res) => {
    try {
        const { name, subject, availability } = req.body;
        const { branch, semester } = getScope(req);
        if (!name || !subject || !availability) {
            return res.status(400).json({ success: false, error: 'Teacher name, subject specialization, and availability days are required.' });
        }
        const created = db.addTeacher(name.trim().toUpperCase(), subject.trim(), availability.trim(), branch, semester);
        const sync = broadcastSync('teacher_added', { branch, semester, id: created.id });
        res.status(201).json({ success: true, data: created, syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/teachers/:id', (req, res) => {
    try {
        const updated = db.updateTeacher(req.params.id, req.body);
        if (!updated) {
            return res.status(404).json({ success: false, error: 'Teacher not found.' });
        }
        const sync = broadcastSync('teacher_updated', { branch: updated.branch, semester: updated.semester, id: updated.id });
        res.json({ success: true, data: updated, syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/teachers/:id', (req, res) => {
    try {
        const existing = db.getTeacherById(req.params.id);
        db.deleteTeacher(req.params.id);
        const sync = broadcastSync('teacher_deleted', { branch: existing?.branch, semester: existing?.semester });
        res.json({ success: true, message: 'Teacher deleted successfully', syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ================= SUBJECTS CRUD =================
app.get('/api/subjects', (req, res) => {
    try {
        const { branch, semester } = getScope(req);
        res.json({ success: true, branch, semester, data: db.getSubjects({ branch, semester }) });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/subjects', (req, res) => {
    try {
        const { name, teacher, periodsPerWeek, groupName, roomType } = req.body;
        const { branch, semester } = getScope(req);
        if (!name || !teacher || !periodsPerWeek || !groupName || !roomType) {
            return res.status(400).json({ success: false, error: 'All subject fields (name, teacher, periodsPerWeek, groupName, roomType) are required.' });
        }
        const created = db.addSubject({
            name: name.trim(),
            teacher: teacher.trim().toUpperCase(),
            periodsPerWeek: Number(periodsPerWeek),
            groupName: groupName.trim().toUpperCase(),
            roomType: roomType.trim(),
            branch,
            semester
        });
        const sync = broadcastSync('subject_added', { branch, semester, id: created.id });
        res.status(201).json({ success: true, data: created, syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/subjects/:id', (req, res) => {
    try {
        if (req.body.periodsPerWeek !== undefined && Number(req.body.periodsPerWeek) <= 0) {
            return res.status(400).json({ success: false, error: 'Periods per week must be greater than zero.' });
        }
        const updated = db.updateSubject(req.params.id, req.body);
        if (!updated) {
            return res.status(404).json({ success: false, error: 'Subject not found.' });
        }
        const sync = broadcastSync('subject_updated', { branch: updated.branch, semester: updated.semester, id: updated.id });
        res.json({ success: true, data: updated, syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/subjects/:id', (req, res) => {
    try {
        const existing = db.getSubjectById(req.params.id);
        db.deleteSubject(req.params.id);
        const sync = broadcastSync('subject_deleted', { branch: existing?.branch, semester: existing?.semester });
        res.json({ success: true, message: 'Subject deleted successfully', syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ================= ROOMS CRUD =================
app.get('/api/rooms', (req, res) => {
    try {
        res.json({ success: true, data: db.getRooms() });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/rooms', (req, res) => {
    try {
        const { name, capacity, type } = req.body;
        if (!name || !capacity || Number(capacity) <= 0 || !type) {
            return res.status(400).json({ success: false, error: 'Room name, positive capacity, and type are required.' });
        }
        const created = db.addRoom(name.trim().toUpperCase(), capacity, type.trim());
        const sync = broadcastSync('room_added', { id: created.id });
        res.status(201).json({ success: true, data: created, syncVersion: sync.version });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ success: false, error: 'Room with that name already exists.' });
        }
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/rooms/:id', (req, res) => {
    try {
        if (req.body.capacity !== undefined && Number(req.body.capacity) <= 0) {
            return res.status(400).json({ success: false, error: 'Room capacity must be greater than zero.' });
        }
        const updated = db.updateRoom(req.params.id, req.body);
        if (!updated) {
            return res.status(404).json({ success: false, error: 'Room not found.' });
        }
        const sync = broadcastSync('room_updated', { id: updated.id });
        res.json({ success: true, data: updated, syncVersion: sync.version });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ success: false, error: 'Another room with that name already exists.' });
        }
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/rooms/:id', (req, res) => {
    try {
        db.deleteRoom(req.params.id);
        const sync = broadcastSync('room_deleted');
        res.json({ success: true, message: 'Room deleted successfully', syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ================= ACADEMIC CALENDAR HOLIDAYS =================
app.get('/api/calendar/holidays', (req, res) => {
    try {
        res.json({ success: true, data: db.getHolidays() });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/calendar/holidays', (req, res) => {
    try {
        const { date, name, type } = req.body;
        if (!date || !name) {
            return res.status(400).json({ success: false, error: 'Holiday date and name are required.' });
        }
        const created = db.addHoliday(date.trim(), name.trim(), type || 'Holiday');
        const sync = broadcastSync('holiday_added', { id: created.id });
        res.status(201).json({ success: true, data: created, syncVersion: sync.version });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ success: false, error: 'A holiday on that date already exists.' });
        }
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/calendar/holidays/:id', (req, res) => {
    try {
        db.deleteHoliday(req.params.id);
        const sync = broadcastSync('holiday_deleted');
        res.json({ success: true, message: 'Holiday deleted', syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ================= SETTINGS =================
app.get('/api/settings', (req, res) => {
    try {
        const { branch, semester } = getScope(req);
        res.json({ success: true, data: db.getSettings(branch, semester) });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

function handleSaveSettings(req, res) {
    try {
        const { workingDays, periodsPerDay } = req.body;
        const { branch, semester } = getScope(req);
        if (workingDays !== undefined && (Number(workingDays) < 1 || Number(workingDays) > 7)) {
            return res.status(400).json({ success: false, error: 'Working days must be between 1 and 7.' });
        }
        if (periodsPerDay !== undefined && (Number(periodsPerDay) < 1 || Number(periodsPerDay) > 12)) {
            return res.status(400).json({ success: false, error: 'Periods per day must be between 1 and 12.' });
        }
        const updated = db.saveScopedSettings(branch, semester, { workingDays, periodsPerDay });
        const sync = broadcastSync('settings_updated', { branch, semester });
        res.json({ success: true, data: updated, settings: updated, syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
}

app.post('/api/settings', handleSaveSettings);
app.put('/api/settings', handleSaveSettings);

// ================= OPTIMIZATION & GENERATION =================
app.post('/api/generate', (req, res) => {
    try {
        const body = req.body || {};
        const { branch, semester } = getScope(req);

        const groups = body.groups || db.getGroups({ branch, semester });
        const teachers = body.teachers || db.getTeachers({ branch, semester });
        const subjects = body.subjects || db.getSubjects({ branch, semester });
        const rooms = body.rooms || db.getRooms();
        const settings = body.settings || db.getSettings(branch, semester);

        const formattedSubjects = subjects.map(s => ({
            name: s.name,
            teacher: s.teacher,
            periods: s.periodsPerWeek || s.periods,
            group: s.groupName || s.group,
            roomType: s.roomType
        }));

        const externalBusySlots = body.ignoreExternalConflicts
            ? []
            : collectExternalBusySlots(branch, semester);

        const result = runNativeOptimization({
            groups,
            teachers,
            subjects: formattedSubjects,
            rooms,
            settings,
            externalBusySlots
        });

        const payload = {
            ...result,
            branch,
            semester,
            settings,
            generatedAt: new Date().toISOString()
        };

        const saved = db.saveTimetable(branch, semester, payload);
        const sync = broadcastSync('timetable_generated', { branch, semester, score: saved.score });
        res.json({ ...saved, syncVersion: sync.version });
    } catch (err) {
        console.error('[GENERATE ERROR]', err.message);
        res.status(400).json({ success: false, error: err.message });
    }
});

/**
 * Generate & save a personal timetable from direct user/teacher inputs:
 * branch, semester, teacherName, availability, courses ([{ subject, group, students, periodsPerWeek, roomType }]),
 * workingDays, periodsPerDay. Persists inputs into DB for that (branch, semester) and schedules conflict-free.
 */
app.post('/api/generate-teacher', (req, res) => {
    try {
        const body = req.body || {};
        const branch = db.normalizeBranch(body.branch || db.DEFAULT_BRANCH);
        const semester = db.normalizeSemester(body.semester || db.DEFAULT_SEMESTER);
        const teacherName = String(body.teacherName || body.teacher || '').trim().toUpperCase();
        const availability = String(body.availability || 'Mon,Tue,Wed,Thu,Fri').trim();
        const courses = Array.isArray(body.courses) ? body.courses : [];

        if (!teacherName) {
            return res.status(400).json({ success: false, error: 'Teacher name is required.' });
        }
        if (courses.length === 0) {
            return res.status(400).json({ success: false, error: 'Please provide at least one subject & class assignment.' });
        }

        const workingDays = Math.min(7, Math.max(1, Number(body.workingDays || db.getSettings(branch, semester).workingDays || 5)));
        const periodsPerDay = Math.min(12, Math.max(1, Number(body.periodsPerDay || db.getSettings(branch, semester).periodsPerDay || 6)));
        db.saveScopedSettings(branch, semester, { workingDays, periodsPerDay });

        // Upsert teacher in this branch & semester
        const existingTeachers = db.getTeachers({ branch, semester });
        const matchedTeacher = existingTeachers.find(t => t.name.toUpperCase() === teacherName);
        const mainSubjectLabel = courses.map(c => String(c.subject || '').trim()).filter(Boolean).join(' / ') || 'General';
        if (matchedTeacher) {
            db.updateTeacher(matchedTeacher.id, { subject: mainSubjectLabel, availability });
        } else {
            db.addTeacher(teacherName, mainSubjectLabel, availability, branch, semester);
        }

        // Upsert referenced student groups & subjects in this branch & semester
        const existingGroups = db.getGroups({ branch, semester });
        const existingSubjects = db.getSubjects({ branch, semester });

        for (const c of courses) {
            const gName = String(c.group || c.groupName || '').trim().toUpperCase();
            const sName = String(c.subject || '').trim();
            const pWeek = Math.max(1, Number(c.periodsPerWeek || 3));
            const rType = String(c.roomType || 'Classroom').trim();
            const studentsCount = Math.max(1, Number(c.students || 60));

            if (!gName || !sName) continue;

            if (!existingGroups.some(g => g.name.toUpperCase() === gName)) {
                const addedG = db.addGroup(gName, studentsCount, branch, semester);
                existingGroups.push(addedG);
            }

            const existingSubj = existingSubjects.find(
                s => s.name.toLowerCase() === sName.toLowerCase()
                    && s.groupName.toUpperCase() === gName
                    && s.teacher.toUpperCase() === teacherName
            );
            if (existingSubj) {
                db.updateSubject(existingSubj.id, { periodsPerWeek: pWeek, roomType: rType });
            } else {
                const addedS = db.addSubject({
                    name: sName,
                    teacher: teacherName,
                    periodsPerWeek: pWeek,
                    groupName: gName,
                    roomType: rType,
                    branch,
                    semester
                });
                existingSubjects.push(addedS);
            }
        }

        const scopeGroups = db.getGroups({ branch, semester });
        const scopeTeachers = db.getTeachers({ branch, semester });
        const scopeSubjects = db.getSubjects({ branch, semester }).map(s => ({
            name: s.name,
            teacher: s.teacher,
            periods: s.periodsPerWeek,
            group: s.groupName,
            roomType: s.roomType
        }));
        const rooms = db.getRooms();
        const settings = db.getSettings(branch, semester);
        const externalBusySlots = collectExternalBusySlots(branch, semester);

        const result = optimizeTimetable({
            groups: scopeGroups,
            teachers: scopeTeachers,
            subjects: scopeSubjects,
            rooms,
            settings,
            externalBusySlots
        });

        const payload = {
            ...result,
            branch,
            semester,
            settings,
            generatedAt: new Date().toISOString()
        };

        const saved = db.saveTimetable(branch, semester, payload);
        const sync = broadcastSync('teacher_timetable_generated', { branch, semester, teacherName });

        const teacherSlots = (saved.timetable || []).filter(s => s.teacher.toUpperCase() === teacherName);
        res.json({
            ...saved,
            teacherName,
            teacherSchedule: teacherSlots,
            weeklyHours: teacherSlots.length,
            syncVersion: sync.version
        });
    } catch (err) {
        console.error('[GENERATE TEACHER ERROR]', err.message);
        res.status(400).json({ success: false, error: err.message });
    }
});

/**
 * Save collaborative manual slot edits directly to persisted timetable and re-validate conflicts.
 */
app.put('/api/timetable/latest', (req, res) => {
    try {
        const { branch, semester } = getScope(req);
        const { timetable, settings: overrideSettings } = req.body || {};
        if (!Array.isArray(timetable)) {
            return res.status(400).json({ error: 'timetable array is required.' });
        }

        const groups = db.getGroups({ branch, semester });
        const teachers = db.getTeachers({ branch, semester });
        const subjects = db.getSubjects({ branch, semester });
        const rooms = db.getRooms();
        const settings = overrideSettings || db.getSettings(branch, semester);
        const externalBusySlots = collectExternalBusySlots(branch, semester);

        const normalizedSlots = timetable.map((slot, idx) => {
            const dIdx = slot.dayIndex !== undefined
                ? Number(slot.dayIndex)
                : DAYS.findIndex(d => d.toLowerCase() === String(slot.day || '').trim().toLowerCase());
            return {
                id: slot.id || idx + 1,
                dayIndex: dIdx >= 0 ? dIdx : 0,
                day: slot.day || DAYS[dIdx >= 0 ? dIdx : 0],
                period: Number(slot.period || 1),
                subject: String(slot.subject || '').trim(),
                teacher: String(slot.teacher || '').trim().toUpperCase(),
                group: String(slot.group || '').trim().toUpperCase(),
                room: String(slot.room || '').trim().toUpperCase(),
                roomType: slot.roomType || 'Classroom'
            };
        });

        const validation = validateTimetable({
            timetable: normalizedSlots,
            groups,
            teachers,
            subjects,
            rooms,
            workingDays: Number(settings.workingDays || 5),
            periodsPerDay: Number(settings.periodsPerDay || 6),
            externalBusySlots
        });

        const prev = db.getTimetable(branch, semester) || {};
        const payload = {
            ...prev,
            success: true,
            branch,
            semester,
            settings,
            timetable: normalizedSlots,
            validation,
            editedManually: true,
            generatedAt: prev.generatedAt || new Date().toISOString()
        };

        const saved = db.saveTimetable(branch, semester, payload);
        const sync = broadcastSync('timetable_edited', { branch, semester });
        res.json({ ...saved, syncVersion: sync.version });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/timetable/latest', (req, res) => {
    try {
        if (req.query.all === 'true' || String(req.query.branch || '').toUpperCase() === 'ALL') {
            return res.json({
                success: true,
                timetables: db.getAllTimetables(),
                sync: db.getSyncState()
            });
        }
        const { branch, semester } = getScope(req);
        const latest = db.getTimetable(branch, semester);
        if (!latest) {
            return res.status(404).json({ success: false, error: `No timetable saved yet for ${branch} (${semester}). Generate one to persist and share.` });
        }
        res.json({ success: true, ...latest, syncVersion: db.getSyncState().version });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ================= PERSONAL TEACHER TIMETABLE & WORKLOAD API =================
app.get('/api/timetable/teacher/:name', (req, res) => {
    try {
        const targetName = decodeURIComponent(req.params.name).trim().toUpperCase();
        const branchFilter = req.query.branch ? db.normalizeBranch(req.query.branch) : 'ALL';
        const semesterFilter = req.query.semester ? db.normalizeSemester(req.query.semester) : 'ALL';

        const allTimetables = db.getAllTimetables();
        const teacherEntries = db.getTeachers({ branch: branchFilter, semester: semesterFilter })
            .filter(t => t.name.toUpperCase() === targetName);

        const teacherSubjects = db.getSubjects({ branch: branchFilter, semester: semesterFilter })
            .filter(s => s.teacher.toUpperCase() === targetName);

        const matchingTimetables = allTimetables.filter(tt => {
            if (branchFilter !== 'ALL' && db.normalizeBranch(tt.branch) !== branchFilter) return false;
            if (semesterFilter !== 'ALL' && db.normalizeSemester(tt.semester) !== semesterFilter) return false;
            return true;
        });

        const slots = [];
        let maxWorkingDays = 5;
        let maxPeriodsPerDay = 6;
        for (const tt of matchingTimetables) {
            maxWorkingDays = Math.max(maxWorkingDays, Number(tt.settings?.workingDays || 5));
            maxPeriodsPerDay = Math.max(maxPeriodsPerDay, Number(tt.settings?.periodsPerDay || 6));
            for (const s of tt.timetable || []) {
                if (String(s.teacher || '').trim().toUpperCase() === targetName) {
                    slots.push({
                        ...s,
                        branch: tt.branch,
                        semester: tt.semester
                    });
                }
            }
        }

        const activeDays = DAYS.slice(0, maxWorkingDays);
        const sections = Array.from(new Set(slots.map(s => `${s.branch} ${s.group} (${s.semester})`)));
        const branchesTaught = Array.from(new Set(slots.map(s => s.branch)));
        const semestersTaught = Array.from(new Set(slots.map(s => s.semester)));

        const dailySummary = activeDays.map((day, dIdx) => {
            const daySlots = slots.filter(s => s.day === day || s.dayIndex === dIdx);
            const busyPeriods = new Set(daySlots.map(s => Number(s.period)));
            const freePeriods = [];
            for (let p = 1; p <= maxPeriodsPerDay; p++) {
                if (!busyPeriods.has(p)) freePeriods.push(p);
            }
            return {
                day,
                dayIndex: dIdx,
                hoursWorked: daySlots.length,
                freePeriods,
                freeCount: freePeriods.length
            };
        });

        res.json({
            success: true,
            teacher: {
                name: targetName,
                subject: teacherEntries.map(t => t.subject).filter((v, i, a) => a.indexOf(v) === i).join(', ') || 'Faculty',
                availability: teacherEntries.map(t => t.availability).filter((v, i, a) => a.indexOf(v) === i).join(' | ') || 'Mon-Fri',
                branches: branchesTaught,
                semesters: semestersTaught
            },
            settings: { workingDays: maxWorkingDays, periodsPerDay: maxPeriodsPerDay },
            totalHours: slots.length,
            weeklyHours: slots.length,
            totalWeeklyCapacity: maxWorkingDays * maxPeriodsPerDay,
            sectionsCount: sections.length,
            sections,
            subjects: teacherSubjects,
            dailySummary,
            timetable: slots,
            slots
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ================= RESET =================
app.post('/api/reset', (req, res) => {
    try {
        const mode = req.body?.mode === 'custom' ? 'custom' : 'sample';
        const { branch, semester } = getScope(req);
        const result = db.resetToDefaults(mode, branch, semester);
        const sync = broadcastSync('workspace_reset', { mode, branch, semester });
        res.json({
            success: true,
            ...result,
            message: mode === 'custom'
                ? `Workspace cleared for ${branch} (${semester}). Ready for your custom inputs.`
                : 'Sample dataset restored across all branches & semesters.',
            syncVersion: sync.version
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Fallback for SPA routing
app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'API endpoint not found' });
    }
    const indexPath = path.join(frontendPath, 'index.html');
    if (fs.existsSync(indexPath)) {
        return res.sendFile(indexPath);
    }
    next();
});

if (require.main === module) {
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`\n=============================================================`);
        console.log(`  Smart Timetable Optimization Server Running!`);
        console.log(`  Web App:  http://localhost:${PORT}`);
        console.log(`  API Base: http://localhost:${PORT}/api`);
        console.log(`  Live Sync SSE: http://localhost:${PORT}/api/events`);
        console.log(`=============================================================\n`);
    });
}

module.exports = app;
