-- ======================================================
-- Smart Timetable Optimizer - Default Seed Data
-- ======================================================

INSERT OR IGNORE INTO student_groups (name, students) VALUES
('ISE-A', 60),
('ISE-B', 55),
('CSE-A', 60);

INSERT OR IGNORE INTO teachers (name, subject, availability) VALUES
('RAVI', 'MATHEMATICS', 'Mon,Tue,Wed'),
('PRIYA', 'DBMS', 'Mon,Wed,Thu'),
('ANIL', 'JAVA', 'Tue,Thu,Fri');

INSERT OR IGNORE INTO subjects (name, teacher, periods_per_week, group_name, room_type) VALUES
('MATHEMATICS', 'RAVI', 4, 'ISE-A', 'CLASSROOM'),
('DBMS', 'PRIYA', 4, 'ISE-A', 'LAB'),
('JAVA', 'ANIL', 3, 'ISE-A', 'LAB');

INSERT OR IGNORE INTO rooms (name, capacity, room_type) VALUES
('ROOM101', 60, 'CLASSROOM'),
('LAB1', 60, 'LAB'),
('LAB2', 55, 'LAB');

INSERT OR IGNORE INTO academic_calendar (holiday_date, holiday_name, holiday_type) VALUES
('2026-09-03', 'Ganesh Chaturthi', 'Public Holiday'),
('2026-10-02', 'Gandhi Jayanti', 'Public Holiday'),
('2026-10-20', 'College Holiday', 'Institutional Holiday'),
('2026-12-25', 'Christmas', 'Public Holiday');

INSERT OR REPLACE INTO settings (key, value) VALUES
('workingDays', '5'),
('periodsPerDay', '6');
