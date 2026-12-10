-- Seed Data for Smart Timetable Optimization System
-- Multi-branch (ISE, CSE, ECE) and Both Semesters (Odd Semester, Even Semester)

-- Student Groups: ISE Odd Semester
INSERT INTO student_groups (name, students, branch, semester) VALUES
('ISE-3A', 60, 'ISE', 'Odd Semester'),
('ISE-3B', 55, 'ISE', 'Odd Semester'),
('ISE-7A', 52, 'ISE', 'Odd Semester'),
-- ISE Even Semester
('ISE-4A', 58, 'ISE', 'Even Semester'),
('ISE-6A', 54, 'ISE', 'Even Semester'),
-- CSE Odd Semester
('CSE-5A', 62, 'CSE', 'Odd Semester'),
('CSE-5B', 60, 'CSE', 'Odd Semester'),
-- CSE Even Semester
('CSE-4A', 60, 'CSE', 'Even Semester'),
('CSE-6A', 56, 'CSE', 'Even Semester'),
-- ECE Odd & Even Semester
('ECE-3A', 55, 'ECE', 'Odd Semester'),
('ECE-4A', 55, 'ECE', 'Even Semester');

-- Teachers across Branches & Both Semesters
INSERT INTO teachers (name, subject, availability, branch, semester) VALUES
('RAVI', 'Mathematics', 'Mon,Tue,Wed,Thu', 'ISE', 'Odd Semester'),
('PRIYA', 'DBMS', 'Mon,Tue,Wed,Thu,Fri', 'ISE', 'Odd Semester'),
('MEERA', 'Data Structures', 'Mon,Tue,Wed,Thu', 'ISE', 'Odd Semester'),
('ANIL', 'Java', 'Tue,Wed,Thu,Fri', 'ISE', 'Odd Semester'),
('SURESH', 'Digital Logic', 'Mon,Tue,Thu,Fri', 'ISE', 'Odd Semester'),

('RAVI', 'Discrete Math', 'Mon,Tue,Wed,Thu,Fri', 'ISE', 'Even Semester'),
('PRIYA', 'Advanced DBMS', 'Mon,Tue,Wed,Thu,Fri', 'ISE', 'Even Semester'),
('ANIL', 'Web Engineering', 'Mon,Tue,Wed,Thu,Fri', 'ISE', 'Even Semester'),

('MEERA', 'Algorithms', 'Mon,Tue,Wed,Thu', 'CSE', 'Odd Semester'),
('SURESH', 'Operating Systems', 'Mon,Tue,Thu,Fri', 'CSE', 'Odd Semester'),
('KIRAN', 'Computer Networks', 'Mon,Tue,Wed,Thu,Fri', 'CSE', 'Odd Semester'),
('PRIYA', 'DBMS', 'Mon,Tue,Wed,Thu,Fri', 'CSE', 'Odd Semester'),

('MEERA', 'Compiler Design', 'Mon,Tue,Wed,Thu,Fri', 'CSE', 'Even Semester'),
('KIRAN', 'Distributed Systems', 'Mon,Tue,Wed,Thu,Fri', 'CSE', 'Even Semester'),
('SURESH', 'Computer Architecture', 'Mon,Tue,Thu,Fri', 'CSE', 'Even Semester'),

('ARUN', 'Signals and Systems', 'Mon,Tue,Wed,Thu,Fri', 'ECE', 'Odd Semester'),
('DIVYA', 'VLSI Design', 'Mon,Tue,Wed,Thu,Fri', 'ECE', 'Odd Semester'),
('ARUN', 'Communication Theory', 'Mon,Tue,Wed,Thu,Fri', 'ECE', 'Even Semester');

-- Subjects across Branches & Both Semesters
INSERT INTO subjects (name, teacher, periods_per_week, group_name, room_type, branch, semester) VALUES
-- ISE Odd Semester
('Mathematics', 'RAVI', 4, 'ISE-3A', 'Classroom', 'ISE', 'Odd Semester'),
('DBMS', 'PRIYA', 4, 'ISE-3A', 'Classroom', 'ISE', 'Odd Semester'),
('DBMS Lab', 'PRIYA', 2, 'ISE-3A', 'Lab', 'ISE', 'Odd Semester'),
('Data Structures', 'MEERA', 4, 'ISE-3A', 'Classroom', 'ISE', 'Odd Semester'),
('Java', 'ANIL', 3, 'ISE-3A', 'Classroom', 'ISE', 'Odd Semester'),
('Digital Logic', 'SURESH', 3, 'ISE-3A', 'Classroom', 'ISE', 'Odd Semester'),

('Mathematics', 'RAVI', 4, 'ISE-3B', 'Classroom', 'ISE', 'Odd Semester'),
('DBMS', 'PRIYA', 3, 'ISE-3B', 'Classroom', 'ISE', 'Odd Semester'),
('DBMS Lab', 'PRIYA', 2, 'ISE-3B', 'Lab', 'ISE', 'Odd Semester'),
('Data Structures', 'MEERA', 4, 'ISE-3B', 'Classroom', 'ISE', 'Odd Semester'),
('Java', 'ANIL', 3, 'ISE-3B', 'Classroom', 'ISE', 'Odd Semester'),

('Cloud Computing', 'ANIL', 4, 'ISE-7A', 'Classroom', 'ISE', 'Odd Semester'),
('Cloud Lab', 'ANIL', 2, 'ISE-7A', 'Lab', 'ISE', 'Odd Semester'),

-- ISE Even Semester
('Discrete Math', 'RAVI', 4, 'ISE-4A', 'Classroom', 'ISE', 'Even Semester'),
('Advanced DBMS', 'PRIYA', 4, 'ISE-4A', 'Classroom', 'ISE', 'Even Semester'),
('Web Engineering', 'ANIL', 4, 'ISE-6A', 'Classroom', 'ISE', 'Even Semester'),
('Web Lab', 'ANIL', 2, 'ISE-6A', 'Lab', 'ISE', 'Even Semester'),

-- CSE Odd Semester
('Algorithms', 'MEERA', 4, 'CSE-5A', 'Classroom', 'CSE', 'Odd Semester'),
('Operating Systems', 'SURESH', 4, 'CSE-5A', 'Classroom', 'CSE', 'Odd Semester'),
('Computer Networks', 'KIRAN', 3, 'CSE-5A', 'Classroom', 'CSE', 'Odd Semester'),
('Networks Lab', 'KIRAN', 2, 'CSE-5A', 'Lab', 'CSE', 'Odd Semester'),
('DBMS', 'PRIYA', 3, 'CSE-5A', 'Classroom', 'CSE', 'Odd Semester'),

('Algorithms', 'MEERA', 4, 'CSE-5B', 'Classroom', 'CSE', 'Odd Semester'),
('Operating Systems', 'SURESH', 4, 'CSE-5B', 'Classroom', 'CSE', 'Odd Semester'),
('Computer Networks', 'KIRAN', 3, 'CSE-5B', 'Classroom', 'CSE', 'Odd Semester'),
('Networks Lab', 'KIRAN', 2, 'CSE-5B', 'Lab', 'CSE', 'Odd Semester'),

-- CSE Even Semester
('Compiler Design', 'MEERA', 4, 'CSE-4A', 'Classroom', 'CSE', 'Even Semester'),
('Computer Architecture', 'SURESH', 4, 'CSE-4A', 'Classroom', 'CSE', 'Even Semester'),
('Distributed Systems', 'KIRAN', 4, 'CSE-6A', 'Classroom', 'CSE', 'Even Semester'),
('Systems Lab', 'KIRAN', 2, 'CSE-6A', 'Lab', 'CSE', 'Even Semester'),

-- ECE Odd & Even Semester
('Signals and Systems', 'ARUN', 4, 'ECE-3A', 'Classroom', 'ECE', 'Odd Semester'),
('VLSI Design', 'DIVYA', 3, 'ECE-3A', 'Classroom', 'ECE', 'Odd Semester'),
('VLSI Lab', 'DIVYA', 2, 'ECE-3A', 'Lab', 'ECE', 'Odd Semester'),
('Communication Theory', 'ARUN', 4, 'ECE-4A', 'Classroom', 'ECE', 'Even Semester');

-- Shared Campus Rooms
INSERT INTO rooms (name, capacity, type) VALUES
('ROOM101', 70, 'Classroom'),
('ROOM102', 70, 'Classroom'),
('ROOM201', 65, 'Classroom'),
('ROOM202', 65, 'Classroom'),
('LAB1', 65, 'Lab'),
('LAB2', 65, 'Lab'),
('LAB3', 65, 'Lab');

-- Academic Calendar Holidays
INSERT INTO academic_calendar (holiday_date, name, type) VALUES
('2026-01-26', 'Republic Day', 'Holiday'),
('2026-08-15', 'Independence Day', 'Holiday'),
('2026-10-02', 'Gandhi Jayanti', 'Holiday'),
('2026-12-25', 'Christmas Day', 'Holiday');

-- Default & Scoped Settings
INSERT INTO settings (key, value) VALUES
('workingDays', '5'),
('periodsPerDay', '6'),
('ISE::Odd Semester::workingDays', '5'),
('ISE::Odd Semester::periodsPerDay', '6'),
('ISE::Even Semester::workingDays', '5'),
('ISE::Even Semester::periodsPerDay', '6'),
('CSE::Odd Semester::workingDays', '5'),
('CSE::Odd Semester::periodsPerDay', '6'),
('CSE::Even Semester::workingDays', '5'),
('CSE::Even Semester::periodsPerDay', '6'),
('ECE::Odd Semester::workingDays', '5'),
('ECE::Odd Semester::periodsPerDay', '6'),
('ECE::Even Semester::workingDays', '5'),
('ECE::Even Semester::periodsPerDay', '6');

-- Initial Sync Version
INSERT OR REPLACE INTO sync_state (id, version, last_event) VALUES (1, 1, 'seed_initialized');
