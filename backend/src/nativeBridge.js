/**
 * Bridge between Node.js API and native C++ optimization binary (main.exe / main).
 * Generates input.txt, invokes the binary, and parses output.txt.
 * Falls back gracefully to optimizer.js if native execution is unavailable.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { optimizeTimetable, validateTimetable } = require('./optimizer');

const BACKEND_DIR = path.resolve(__dirname, '..');
const INPUT_PATH = path.join(BACKEND_DIR, 'input.txt');
const OUTPUT_PATH = path.join(BACKEND_DIR, 'output.txt');

function getExecutablePath() {
    if (process.platform === 'win32') {
        const exe = path.join(BACKEND_DIR, 'main.exe');
        if (fs.existsSync(exe)) return exe;
    } else {
        const bin = path.join(BACKEND_DIR, 'main');
        if (fs.existsSync(bin)) return bin;
    }
    return null;
}

function writeInputFile({ groups, teachers, subjects, rooms, settings }) {
    let content = 'GROUPS\n';
    groups.forEach(g => {
        content += `${g.name},${g.students}\n`;
    });

    content += '\nTEACHERS\n';
    teachers.forEach(t => {
        content += `${t.name},${t.subject},${t.availability}\n`;
    });

    content += '\nSUBJECTS\n';
    subjects.forEach(s => {
        content += `${s.name},${s.teacher},${s.periods || s.periods_per_week},${s.group || s.group_name},${s.roomType || s.room_type}\n`;
    });

    content += '\nROOMS\n';
    rooms.forEach(r => {
        content += `${r.name},${r.capacity},${r.type || r.room_type}\n`;
    });

    content += '\nSETTINGS\n';
    const workingDays = settings?.workingDays || 5;
    const periodsPerDay = settings?.periodsPerDay || 6;
    content += `${workingDays},${periodsPerDay}\n`;

    fs.writeFileSync(INPUT_PATH, content, 'utf-8');
}

function parseOutputFile(rooms) {
    if (!fs.existsSync(OUTPUT_PATH)) return null;
    const lines = fs.readFileSync(OUTPUT_PATH, 'utf-8').split(/\r?\n/).filter(Boolean);
    if (lines.length <= 1) return null;

    const timetable = [];
    let id = 1;

    for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(',').map(s => s.trim());
        if (parts.length >= 6) {
            const [group, day, period, subject, teacher, room] = parts;
            const matchedRoom = rooms.find(r => r.name === room);
            timetable.push({
                id: id++,
                day,
                period: Number(period),
                subject,
                teacher,
                group,
                room,
                roomType: matchedRoom ? (matchedRoom.type || matchedRoom.room_type) : 'CLASSROOM'
            });
        }
    }

    return timetable;
}

function runNativeOptimization({ groups, teachers, subjects, rooms, settings, externalBusySlots = [] }) {
    const exe = getExecutablePath();
    if (!exe || process.env.NATIVE_ENGINE === 'false' || (externalBusySlots && externalBusySlots.length > 0)) {
        console.log('[NativeBridge] Using JavaScript constraint optimizer (multi-scope conflict validation active).');
        return optimizeTimetable({ groups, teachers, subjects, rooms, settings, externalBusySlots });
    }

    try {
        console.log(`[NativeBridge] Executing native solver: ${exe}`);
        writeInputFile({ groups, teachers, subjects, rooms, settings });

        // Ensure DLL directory is in PATH for Windows MinGW binaries
        const env = { ...process.env };
        if (process.platform === 'win32') {
            env.PATH = `${BACKEND_DIR};${env.PATH || ''}`;
        }

        const result = spawnSync(exe, [], {
            cwd: BACKEND_DIR,
            env,
            timeout: 10000,
            encoding: 'utf-8'
        });

        if (result.status === 0) {
            const timetable = parseOutputFile(rooms);
            if (timetable && timetable.length > 0) {
                const validation = validateTimetable({
                    timetable,
                    groups,
                    teachers,
                    subjects,
                    rooms,
                    workingDays: Number(settings?.workingDays || 5),
                    periodsPerDay: Number(settings?.periodsPerDay || 6),
                    externalBusySlots
                });

                if (validation.conflicts.length === 0 && validation.unscheduled.length === 0) {
                    console.log(`[NativeBridge] Successfully generated ${timetable.length} conflict-free assignments via native C++ engine.`);
                    const jsResult = optimizeTimetable({ groups, teachers, subjects, rooms, settings, externalBusySlots });
                    return {
                        success: true,
                        engine: 'C++ Native Solver (main.exe)',
                        score: jsResult.score,
                        metrics: jsResult.metrics,
                        validation,
                        timetable
                    };
                }
                console.warn('[NativeBridge] Native solver output had conflicts or missing periods; falling back to conflict-safe JS engine.');
            }
        }

        console.warn(`[NativeBridge] Native solver exited with code ${result.status}. Output: ${result.stderr || result.stdout}`);
    } catch (err) {
        console.warn('[NativeBridge] Native execution error, falling back to JS optimizer:', err.message);
    }

    return optimizeTimetable({ groups, teachers, subjects, rooms, settings, externalBusySlots });
}

module.exports = {
    runNativeOptimization
};
