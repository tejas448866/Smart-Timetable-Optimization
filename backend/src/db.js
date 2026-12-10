const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

const IS_VERCEL = !!process.env.VERCEL;
const DEFAULT_DB_PATH = IS_VERCEL
  ? '/tmp/timetable.db'
  : path.resolve(__dirname, '../../database/timetable.db');

const DB_PATH = process.env.DATABASE_PATH || DEFAULT_DB_PATH;
const SCHEMA_PATH = path.resolve(__dirname, '../../database/schema.sql');
const SEED_PATH = path.resolve(__dirname, '../../database/seed.sql');

const DEFAULT_BRANCH = 'ISE';
const DEFAULT_SEMESTER = 'Odd Semester';

let dbInstance = null;

function normalizeBranch(branch) {
  const cleaned = String(branch || '').trim();
  if (!cleaned) return DEFAULT_BRANCH;
  if (cleaned.toUpperCase() === 'ALL') return 'ALL';
  return cleaned;
}

function normalizeSemester(semester) {
  const cleaned = String(semester || '').trim();
  if (!cleaned) return DEFAULT_SEMESTER;
  if (cleaned.toUpperCase() === 'ALL') return 'ALL';
  if (/^odd$/i.test(cleaned)) return 'Odd Semester';
  if (/^even$/i.test(cleaned)) return 'Even Semester';
  return cleaned;
}

function makeScopeKey(branch, semester) {
  return `${normalizeBranch(branch)}::${normalizeSemester(semester)}`;
}

function getColumnNames(db, tableName) {
  try {
    return db.prepare(`PRAGMA table_info(${tableName})`).all().map(c => c.name);
  } catch {
    return [];
  }
}

function migrateLegacySchema(db) {
  // Rebuild student_groups if branch column is missing (also updates UNIQUE constraint to (name, branch, semester))
  const groupCols = getColumnNames(db, 'student_groups');
  if (groupCols.length > 0 && !groupCols.includes('branch')) {
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE student_groups_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name VARCHAR(50) NOT NULL,
        students INT NOT NULL CHECK (students > 0),
        branch VARCHAR(50) NOT NULL DEFAULT 'ISE',
        semester VARCHAR(50) NOT NULL DEFAULT 'Odd Semester',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(name, branch, semester)
      );
      INSERT INTO student_groups_new (id, name, students, branch, semester, created_at)
      SELECT id, name, students, 'ISE', 'Odd Semester', created_at FROM student_groups;
      DROP TABLE student_groups;
      ALTER TABLE student_groups_new RENAME TO student_groups;
      COMMIT;
    `);
  }

  const teacherCols = getColumnNames(db, 'teachers');
  if (teacherCols.length > 0 && !teacherCols.includes('branch')) {
    db.exec(`
      ALTER TABLE teachers ADD COLUMN branch VARCHAR(50) NOT NULL DEFAULT 'ISE';
      ALTER TABLE teachers ADD COLUMN semester VARCHAR(50) NOT NULL DEFAULT 'Odd Semester';
    `);
  }

  const subjectCols = getColumnNames(db, 'subjects');
  if (subjectCols.length > 0 && !subjectCols.includes('branch')) {
    db.exec(`
      ALTER TABLE subjects ADD COLUMN branch VARCHAR(50) NOT NULL DEFAULT 'ISE';
      ALTER TABLE subjects ADD COLUMN semester VARCHAR(50) NOT NULL DEFAULT 'Odd Semester';
    `);
  }
}

function getDB() {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = new DatabaseSync(DB_PATH);

  // Enable WAL mode for concurrent reads/writes and reliability
  try {
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA busy_timeout = 5000;');
  } catch {
    // Ignore on read-only or ephemeral filesystems
  }

  if (fs.existsSync(SCHEMA_PATH)) {
    const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
    dbInstance.exec(schema);
  }

  migrateLegacySchema(dbInstance);

  // Ensure sync_state row exists
  dbInstance.exec(`
    INSERT OR IGNORE INTO sync_state (id, version, last_event) VALUES (1, 1, 'init');
  `);

  // Seed database only if completely empty
  const countRow = dbInstance.prepare('SELECT COUNT(*) as cnt FROM student_groups').get();
  if (countRow.cnt === 0 && fs.existsSync(SEED_PATH)) {
    const seed = fs.readFileSync(SEED_PATH, 'utf8');
    dbInstance.exec(seed);
  }

  return dbInstance;
}

function getSyncState() {
  const db = getDB();
  const row = db.prepare('SELECT version, last_event, updated_at FROM sync_state WHERE id = 1').get();
  return row || { version: 1, last_event: 'init', updated_at: new Date().toISOString() };
}

function bumpSyncVersion(eventLabel = 'update') {
  const db = getDB();
  db.prepare(`
    UPDATE sync_state
    SET version = version + 1,
        last_event = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = 1
  `).run(String(eventLabel));
  return getSyncState();
}

function buildScopeFilter(branch, semester) {
  const b = normalizeBranch(branch);
  const s = normalizeSemester(semester);
  const clauses = [];
  const params = [];
  if (b !== 'ALL') {
    clauses.push('branch = ?');
    params.push(b);
  }
  if (s !== 'ALL') {
    clauses.push('semester = ?');
    params.push(s);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return { where, params };
}

function parseGroupScope(branchOrOpts, semesterMaybe) {
  if (branchOrOpts && typeof branchOrOpts === 'object') {
    return {
      branch: branchOrOpts.branch ?? DEFAULT_BRANCH,
      semester: branchOrOpts.semester ?? DEFAULT_SEMESTER
    };
  }
  return {
    branch: branchOrOpts ?? DEFAULT_BRANCH,
    semester: semesterMaybe ?? DEFAULT_SEMESTER
  };
}

// ================== CRUD: Student Groups ==================
function getGroups(branchOrOpts, semesterMaybe) {
  const db = getDB();
  const scope = parseGroupScope(branchOrOpts, semesterMaybe);
  const { where, params } = buildScopeFilter(scope.branch, scope.semester);
  return db.prepare(`SELECT id, name, students, branch, semester FROM student_groups ${where} ORDER BY branch, semester, name`).all(...params);
}

function getGroupById(id) {
  const db = getDB();
  return db.prepare('SELECT id, name, students, branch, semester FROM student_groups WHERE id = ?').get(Number(id));
}

function addGroup(name, students, branch = DEFAULT_BRANCH, semester = DEFAULT_SEMESTER) {
  const db = getDB();
  const b = normalizeBranch(branch === 'ALL' ? DEFAULT_BRANCH : branch);
  const s = normalizeSemester(semester === 'ALL' ? DEFAULT_SEMESTER : semester);
  const stmt = db.prepare('INSERT INTO student_groups (name, students, branch, semester) VALUES (?, ?, ?, ?)');
  const info = stmt.run(name, Number(students), b, s);
  return { id: Number(info.lastInsertRowid), name, students: Number(students), branch: b, semester: s };
}

function updateGroup(id, fields) {
  const db = getDB();
  const existing = getGroupById(id);
  if (!existing) return null;

  const nextName = fields.name !== undefined ? String(fields.name).trim().toUpperCase() : existing.name;
  const nextStudents = fields.students !== undefined ? Number(fields.students) : existing.students;
  const nextBranch = fields.branch !== undefined ? normalizeBranch(fields.branch) : existing.branch;
  const nextSemester = fields.semester !== undefined ? normalizeSemester(fields.semester) : existing.semester;

  db.prepare(`
    UPDATE student_groups
    SET name = ?, students = ?, branch = ?, semester = ?
    WHERE id = ?
  `).run(nextName, nextStudents, nextBranch, nextSemester, Number(id));

  // Keep subjects referencing old group name aligned within same scope
  if (nextName !== existing.name) {
    db.prepare(`
      UPDATE subjects
      SET group_name = ?
      WHERE group_name = ? AND branch = ? AND semester = ?
    `).run(nextName, existing.name, existing.branch, existing.semester);
  }

  return getGroupById(id);
}

function deleteGroup(id) {
  const db = getDB();
  return db.prepare('DELETE FROM student_groups WHERE id = ?').run(Number(id));
}

// ================== CRUD: Teachers ==================
function getTeachers(branchOrOpts, semesterMaybe) {
  const db = getDB();
  const scope = parseGroupScope(branchOrOpts, semesterMaybe);
  const { where, params } = buildScopeFilter(scope.branch, scope.semester);
  return db.prepare(`SELECT id, name, subject, availability, branch, semester FROM teachers ${where} ORDER BY branch, semester, name`).all(...params);
}

function getTeacherById(id) {
  const db = getDB();
  return db.prepare('SELECT id, name, subject, availability, branch, semester FROM teachers WHERE id = ?').get(Number(id));
}

function addTeacher(name, subject, availability, branch = DEFAULT_BRANCH, semester = DEFAULT_SEMESTER) {
  const db = getDB();
  const b = normalizeBranch(branch === 'ALL' ? DEFAULT_BRANCH : branch);
  const s = normalizeSemester(semester === 'ALL' ? DEFAULT_SEMESTER : semester);
  const stmt = db.prepare('INSERT INTO teachers (name, subject, availability, branch, semester) VALUES (?, ?, ?, ?, ?)');
  const info = stmt.run(name, subject, availability, b, s);
  return { id: Number(info.lastInsertRowid), name, subject, availability, branch: b, semester: s };
}

function updateTeacher(id, fields) {
  const db = getDB();
  const existing = getTeacherById(id);
  if (!existing) return null;

  const nextName = fields.name !== undefined ? String(fields.name).trim().toUpperCase() : existing.name;
  const nextSubject = fields.subject !== undefined ? String(fields.subject).trim() : existing.subject;
  const nextAvail = fields.availability !== undefined ? String(fields.availability).trim() : existing.availability;
  const nextBranch = fields.branch !== undefined ? normalizeBranch(fields.branch) : existing.branch;
  const nextSemester = fields.semester !== undefined ? normalizeSemester(fields.semester) : existing.semester;

  db.prepare(`
    UPDATE teachers
    SET name = ?, subject = ?, availability = ?, branch = ?, semester = ?
    WHERE id = ?
  `).run(nextName, nextSubject, nextAvail, nextBranch, nextSemester, Number(id));

  if (nextName !== existing.name) {
    db.prepare(`
      UPDATE subjects
      SET teacher = ?
      WHERE teacher = ? AND branch = ? AND semester = ?
    `).run(nextName, existing.name, existing.branch, existing.semester);
  }

  return getTeacherById(id);
}

function deleteTeacher(id) {
  const db = getDB();
  return db.prepare('DELETE FROM teachers WHERE id = ?').run(Number(id));
}

// ================== CRUD: Subjects ==================
function getSubjects(branchOrOpts, semesterMaybe) {
  const db = getDB();
  const scope = parseGroupScope(branchOrOpts, semesterMaybe);
  const { where, params } = buildScopeFilter(scope.branch, scope.semester);
  return db.prepare(`
    SELECT id, name, teacher, periods_per_week as periodsPerWeek, group_name as groupName, room_type as roomType, branch, semester
    FROM subjects ${where}
    ORDER BY branch, semester, group_name, name
  `).all(...params);
}

function getSubjectById(id) {
  const db = getDB();
  return db.prepare(`
    SELECT id, name, teacher, periods_per_week as periodsPerWeek, group_name as groupName, room_type as roomType, branch, semester
    FROM subjects WHERE id = ?
  `).get(Number(id));
}

function addSubject({ name, teacher, periodsPerWeek, groupName, roomType, branch = DEFAULT_BRANCH, semester = DEFAULT_SEMESTER }) {
  const db = getDB();
  const b = normalizeBranch(branch === 'ALL' ? DEFAULT_BRANCH : branch);
  const s = normalizeSemester(semester === 'ALL' ? DEFAULT_SEMESTER : semester);
  const stmt = db.prepare(`
    INSERT INTO subjects (name, teacher, periods_per_week, group_name, room_type, branch, semester)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(name, teacher, Number(periodsPerWeek), groupName, roomType, b, s);
  return {
    id: Number(info.lastInsertRowid),
    name,
    teacher,
    periodsPerWeek: Number(periodsPerWeek),
    groupName,
    roomType,
    branch: b,
    semester: s
  };
}

function updateSubject(id, fields) {
  const db = getDB();
  const existing = getSubjectById(id);
  if (!existing) return null;

  const nextName = fields.name !== undefined ? String(fields.name).trim() : existing.name;
  const nextTeacher = fields.teacher !== undefined ? String(fields.teacher).trim().toUpperCase() : existing.teacher;
  const nextPeriods = fields.periodsPerWeek !== undefined ? Number(fields.periodsPerWeek) : existing.periodsPerWeek;
  const nextGroup = fields.groupName !== undefined ? String(fields.groupName).trim().toUpperCase() : existing.groupName;
  const nextRoomType = fields.roomType !== undefined ? String(fields.roomType).trim() : existing.roomType;
  const nextBranch = fields.branch !== undefined ? normalizeBranch(fields.branch) : existing.branch;
  const nextSemester = fields.semester !== undefined ? normalizeSemester(fields.semester) : existing.semester;

  db.prepare(`
    UPDATE subjects
    SET name = ?, teacher = ?, periods_per_week = ?, group_name = ?, room_type = ?, branch = ?, semester = ?
    WHERE id = ?
  `).run(nextName, nextTeacher, nextPeriods, nextGroup, nextRoomType, nextBranch, nextSemester, Number(id));

  return getSubjectById(id);
}

function deleteSubject(id) {
  const db = getDB();
  return db.prepare('DELETE FROM subjects WHERE id = ?').run(Number(id));
}

// ================== CRUD: Rooms ==================
function getRooms() {
  const db = getDB();
  return db.prepare('SELECT id, name, capacity, type FROM rooms ORDER BY name').all();
}

function getRoomById(id) {
  const db = getDB();
  return db.prepare('SELECT id, name, capacity, type FROM rooms WHERE id = ?').get(Number(id));
}

function addRoom(name, capacity, type) {
  const db = getDB();
  const stmt = db.prepare('INSERT INTO rooms (name, capacity, type) VALUES (?, ?, ?)');
  const info = stmt.run(name, Number(capacity), type);
  return { id: Number(info.lastInsertRowid), name, capacity: Number(capacity), type };
}

function updateRoom(id, fields) {
  const db = getDB();
  const existing = getRoomById(id);
  if (!existing) return null;

  const nextName = fields.name !== undefined ? String(fields.name).trim().toUpperCase() : existing.name;
  const nextCap = fields.capacity !== undefined ? Number(fields.capacity) : existing.capacity;
  const nextType = fields.type !== undefined ? String(fields.type).trim() : existing.type;

  db.prepare('UPDATE rooms SET name = ?, capacity = ?, type = ? WHERE id = ?').run(
    nextName,
    nextCap,
    nextType,
    Number(id)
  );
  return getRoomById(id);
}

function deleteRoom(id) {
  const db = getDB();
  return db.prepare('DELETE FROM rooms WHERE id = ?').run(Number(id));
}

// ================== CRUD: Academic Calendar ==================
function getHolidays() {
  const db = getDB();
  return db.prepare('SELECT id, holiday_date as date, name, type FROM academic_calendar ORDER BY holiday_date').all();
}

function addHoliday(date, name, type = 'Holiday') {
  const db = getDB();
  const stmt = db.prepare('INSERT INTO academic_calendar (holiday_date, name, type) VALUES (?, ?, ?)');
  const info = stmt.run(date, name, type);
  return { id: Number(info.lastInsertRowid), date, name, type };
}

function deleteHoliday(id) {
  const db = getDB();
  return db.prepare('DELETE FROM academic_calendar WHERE id = ?').run(Number(id));
}

// ================== CRUD: Settings (Scoped & Global) ==================
function getSettings(branch = DEFAULT_BRANCH, semester = DEFAULT_SEMESTER) {
  const db = getDB();
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const raw = {};
  for (const r of rows) {
    raw[r.key] = r.value;
  }

  const scopePrefix = makeScopeKey(branch === 'ALL' ? DEFAULT_BRANCH : branch, semester === 'ALL' ? DEFAULT_SEMESTER : semester);
  const workingDaysVal = raw[`${scopePrefix}::workingDays`] ?? raw.workingDays ?? '5';
  const periodsPerDayVal = raw[`${scopePrefix}::periodsPerDay`] ?? raw.periodsPerDay ?? '6';

  return {
    branch: normalizeBranch(branch === 'ALL' ? DEFAULT_BRANCH : branch),
    semester: normalizeSemester(semester === 'ALL' ? DEFAULT_SEMESTER : semester),
    workingDays: Number(workingDaysVal) || 5,
    periodsPerDay: Number(periodsPerDayVal) || 6
  };
}

function saveSetting(key, value) {
  const db = getDB();
  db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)').run(key, String(value));
}

function saveScopedSettings(branch, semester, { workingDays, periodsPerDay }) {
  const scopePrefix = makeScopeKey(branch, semester);
  if (workingDays !== undefined) {
    saveSetting(`${scopePrefix}::workingDays`, Number(workingDays));
    if (normalizeBranch(branch) === DEFAULT_BRANCH && normalizeSemester(semester) === DEFAULT_SEMESTER) {
      saveSetting('workingDays', Number(workingDays));
    }
  }
  if (periodsPerDay !== undefined) {
    saveSetting(`${scopePrefix}::periodsPerDay`, Number(periodsPerDay));
    if (normalizeBranch(branch) === DEFAULT_BRANCH && normalizeSemester(semester) === DEFAULT_SEMESTER) {
      saveSetting('periodsPerDay', Number(periodsPerDay));
    }
  }
  return getSettings(branch, semester);
}

// ================== CRUD: Persisted Timetables ==================
function saveTimetable(branch, semester, payload) {
  const db = getDB();
  const b = normalizeBranch(branch === 'ALL' ? DEFAULT_BRANCH : branch);
  const s = normalizeSemester(semester === 'ALL' ? DEFAULT_SEMESTER : semester);
  const scopeKey = makeScopeKey(b, s);

  const storedPayload = {
    ...payload,
    branch: b,
    semester: s,
    savedAt: new Date().toISOString()
  };

  db.prepare(`
    INSERT OR REPLACE INTO timetables (scope_key, branch, semester, payload_json, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  `).run(scopeKey, b, s, JSON.stringify(storedPayload));

  return storedPayload;
}

function getTimetable(branch = DEFAULT_BRANCH, semester = DEFAULT_SEMESTER) {
  const db = getDB();
  const b = normalizeBranch(branch === 'ALL' ? DEFAULT_BRANCH : branch);
  const s = normalizeSemester(semester === 'ALL' ? DEFAULT_SEMESTER : semester);
  const scopeKey = makeScopeKey(b, s);

  const row = db.prepare('SELECT payload_json, updated_at FROM timetables WHERE scope_key = ?').get(scopeKey);
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.payload_json);
    parsed.savedAt = parsed.savedAt || row.updated_at;
    return parsed;
  } catch {
    return null;
  }
}

function getAllTimetables() {
  const db = getDB();
  const rows = db.prepare('SELECT scope_key, branch, semester, payload_json, updated_at FROM timetables ORDER BY branch, semester').all();
  return rows.map(r => {
    try {
      const parsed = JSON.parse(r.payload_json);
      return {
        scopeKey: r.scope_key,
        branch: r.branch,
        semester: r.semester,
        updatedAt: r.updated_at,
        ...parsed
      };
    } catch {
      return null;
    }
  }).filter(Boolean);
}

function clearTimetable(branch, semester) {
  const db = getDB();
  const scopeKey = makeScopeKey(branch, semester);
  db.prepare('DELETE FROM timetables WHERE scope_key = ?').run(scopeKey);
}

function getAvailableScopes() {
  const db = getDB();
  const rows = db.prepare(`
    SELECT DISTINCT branch, semester FROM student_groups
    UNION
    SELECT DISTINCT branch, semester FROM teachers
    UNION
    SELECT DISTINCT branch, semester FROM subjects
    UNION
    SELECT DISTINCT branch, semester FROM timetables
  `).all();

  const defaultBranches = ['ISE', 'CSE', 'ECE', 'AIML'];
  const branches = Array.from(new Set([...defaultBranches, ...rows.map(r => r.branch).filter(Boolean)]));
  const semesters = ['Odd Semester', 'Even Semester'];
  return { branches, semesters, activeScopes: rows };
}

// ================== Reset / Workspace Mode ==================
function resetToDefaults(mode = 'sample', branch = DEFAULT_BRANCH, semester = DEFAULT_SEMESTER) {
  const db = getDB();

  if (mode === 'custom') {
    const b = normalizeBranch(branch === 'ALL' ? DEFAULT_BRANCH : branch);
    const s = normalizeSemester(semester === 'ALL' ? DEFAULT_SEMESTER : semester);
    const scopeKey = makeScopeKey(b, s);
    db.prepare('DELETE FROM subjects WHERE branch = ? AND semester = ?').run(b, s);
    db.prepare('DELETE FROM teachers WHERE branch = ? AND semester = ?').run(b, s);
    db.prepare('DELETE FROM student_groups WHERE branch = ? AND semester = ?').run(b, s);
    db.prepare('DELETE FROM timetables WHERE scope_key = ?').run(scopeKey);
    return { mode: 'custom', branch: b, semester: s };
  }

  db.exec(`
    DELETE FROM subjects;
    DELETE FROM teachers;
    DELETE FROM student_groups;
    DELETE FROM rooms;
    DELETE FROM academic_calendar;
    DELETE FROM settings;
    DELETE FROM timetables;
  `);
  if (fs.existsSync(SEED_PATH)) {
    const seed = fs.readFileSync(SEED_PATH, 'utf8');
    db.exec(seed);
  }
  return { mode: 'sample' };
}

module.exports = {
  DEFAULT_BRANCH,
  DEFAULT_SEMESTER,
  normalizeBranch,
  normalizeSemester,
  makeScopeKey,
  getDB,
  getSyncState,
  bumpSyncVersion,
  getGroups,
  getGroupById,
  addGroup,
  updateGroup,
  deleteGroup,
  getTeachers,
  getTeacherById,
  addTeacher,
  updateTeacher,
  deleteTeacher,
  getSubjects,
  getSubjectById,
  addSubject,
  updateSubject,
  deleteSubject,
  getRooms,
  getRoomById,
  addRoom,
  updateRoom,
  deleteRoom,
  getHolidays,
  addHoliday,
  deleteHoliday,
  getSettings,
  saveSetting,
  saveScopedSettings,
  saveTimetable,
  getTimetable,
  getAllTimetables,
  clearTimetable,
  getAvailableScopes,
  resetToDefaults
};
