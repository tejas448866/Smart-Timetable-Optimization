/**
 * Smart Timetable Optimization Engine
 * Combines constraint-satisfaction heuristic search, cross-branch/semester conflict checks,
 * and transparent diagnostics for unscheduled sessions.
 */

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function lower(str) {
    return String(str || '').trim().toLowerCase();
}

function normName(str) {
    return String(str || '').trim().toUpperCase();
}

function isTeacherAvailable(teacher, dayIndex) {
    if (!teacher || !teacher.availability) return true;
    const raw = String(teacher.availability).trim();
    if (!raw || lower(raw) === 'all') return true;

    const currentDay = lower(DAYS[dayIndex]);
    const shortDay = currentDay.substring(0, 3);
    const availList = raw.split(',').map(s => lower(s)).filter(Boolean);
    if (availList.length === 0) return true;
    return availList.some(a => a === currentDay || a === shortDay || a.startsWith(shortDay));
}

function isRoomSuitable(subject, room, studentsCount = 0) {
    if (!room) return false;
    const requiredCapacity = Number(subject.students ?? studentsCount ?? 0);
    const capacityOk = Number(room.capacity) >= requiredCapacity;
    const reqType = lower(subject.roomType || subject.room_type || 'Classroom');
    const roomType = lower(room.type || room.room_type || 'Classroom');
    const typeOk = !reqType || roomType === reqType;
    return capacityOk && typeOk;
}

function getGroupStudents(groups, groupName) {
    const g = (groups || []).find(item => normName(item.name) === normName(groupName));
    return g ? Number(g.students || 0) : 0;
}

function getSubjectGroup(subject) {
    return subject.group || subject.groupName || subject.group_name;
}

function getSubjectPeriods(subject) {
    return Math.max(1, Number(subject.periods ?? subject.periodsPerWeek ?? subject.periods_per_week ?? 1));
}

function getSubjectRoomType(subject) {
    return subject.roomType || subject.room_type || 'Classroom';
}

function buildExternalBusyLookup(externalBusySlots = []) {
    const teacherBusy = new Set();
    const roomBusy = new Set();
    const metaByKey = new Map();

    for (const slot of externalBusySlots) {
        const dIdx = slot.dayIndex !== undefined
            ? Number(slot.dayIndex)
            : DAYS.findIndex(d => lower(d) === lower(slot.day));
        if (dIdx < 0) continue;
        const p = Number(slot.period);
        if (slot.teacher) {
            const tKey = `${normName(slot.teacher)}|${dIdx}|${p}`;
            teacherBusy.add(tKey);
            metaByKey.set(`T:${tKey}`, slot);
        }
        if (slot.room) {
            const rKey = `${normName(slot.room)}|${dIdx}|${p}`;
            roomBusy.add(rKey);
            metaByKey.set(`R:${rKey}`, slot);
        }
    }
    return { teacherBusy, roomBusy, metaByKey };
}

function countSubjectOnDay(assignments, subjectName, groupName, dayIndex) {
    let count = 0;
    for (const a of assignments) {
        if (a.subject === subjectName && normName(a.group) === normName(groupName) && a.dayIndex === dayIndex) {
            count++;
        }
    }
    return count;
}

function countGroupOnDay(assignments, groupName, dayIndex) {
    let count = 0;
    for (const a of assignments) {
        if (normName(a.group) === normName(groupName) && a.dayIndex === dayIndex) {
            count++;
        }
    }
    return count;
}

function groupHasPeriod(assignments, groupName, dayIndex, period) {
    return assignments.some(a => normName(a.group) === normName(groupName) && a.dayIndex === dayIndex && a.period === period);
}

function isValidAssignment(candidate, assignments, teachers, externalLookup) {
    const teacherObj = teachers.find(t => normName(t.name) === normName(candidate.teacher));
    if (!isTeacherAvailable(teacherObj, candidate.dayIndex)) {
        return false;
    }

    if (externalLookup) {
        if (externalLookup.teacherBusy.has(`${normName(candidate.teacher)}|${candidate.dayIndex}|${candidate.period}`)) {
            return false;
        }
        if (candidate.room && externalLookup.roomBusy.has(`${normName(candidate.room)}|${candidate.dayIndex}|${candidate.period}`)) {
            return false;
        }
    }

    for (const existing of assignments) {
        if (existing.dayIndex !== candidate.dayIndex || existing.period !== candidate.period) {
            continue;
        }
        if (normName(existing.group) === normName(candidate.group)) return false;
        if (normName(existing.teacher) === normName(candidate.teacher)) return false;
        if (normName(existing.room) === normName(candidate.room)) return false;
    }

    return true;
}

function chooseRoom(subject, assignments, dayIndex, period, rooms, externalLookup, studentsCount) {
    const suitableRooms = rooms.filter(room => isRoomSuitable(subject, room, studentsCount));
    if (suitableRooms.length === 0) return null;

    const available = suitableRooms.filter(room => {
        if (externalLookup && externalLookup.roomBusy.has(`${normName(room.name)}|${dayIndex}|${period}`)) {
            return false;
        }
        return !assignments.some(a => a.dayIndex === dayIndex && a.period === period && normName(a.room) === normName(room.name));
    });

    if (available.length === 0) return null;
    return available[Math.floor(Math.random() * available.length)];
}

function calculateSpreadScore(assignments) {
    const usedDays = new Set(assignments.map(a => a.dayIndex));
    return Math.min(30, usedDays.size * 6);
}

function calculateConsecutiveScore(assignments) {
    let penalty = 0;
    for (let i = 0; i < assignments.length; i++) {
        for (let j = i + 1; j < assignments.length; j++) {
            if (normName(assignments[i].group) === normName(assignments[j].group) && assignments[i].dayIndex === assignments[j].dayIndex) {
                const diff = Math.abs(assignments[i].period - assignments[j].period);
                if (diff === 1) penalty += 3;
                else if (diff === 2) penalty += 1;
            }
        }
    }
    return Math.max(0, 25 - Math.min(25, penalty));
}

function calculateWorkloadScore(assignments, workingDays) {
    if (assignments.length === 0) return 0;
    let score = 25;
    for (let d = 0; d < workingDays; d++) {
        const count = assignments.filter(a => a.dayIndex === d).length;
        if (count > 8) score -= 4;
        if (count === 0) score -= 3;
    }
    return Math.max(0, Math.min(25, score));
}

function calculateRoomScore(assignments, rooms, subjects, groups) {
    if (assignments.length === 0) return 0;
    let correct = 0;
    for (const a of assignments) {
        const room = rooms.find(r => normName(r.name) === normName(a.room));
        const subj = subjects.find(s => s.name === a.subject && normName(getSubjectGroup(s)) === normName(a.group));
        const students = getGroupStudents(groups, a.group);
        if (room && subj && isRoomSuitable(subj, room, students)) {
            correct++;
        }
    }
    return Math.min(20, Math.round((correct * 20) / assignments.length));
}

function evaluateSolution(assignments, workingDays, rooms, subjects, groups) {
    const spread = calculateSpreadScore(assignments);
    const consecutive = calculateConsecutiveScore(assignments);
    const workload = calculateWorkloadScore(assignments, workingDays);
    const room = calculateRoomScore(assignments, rooms, subjects, groups);
    const score = spread + consecutive + workload + room;
    return { score, spread, consecutive, workload, room };
}

function createSingleSolution(groups, teachers, subjects, rooms, workingDays, periodsPerDay, externalLookup) {
    const assignments = [];
    // Sort most constrained / heaviest subjects first
    const sortedSubjects = [...subjects].sort((a, b) => getSubjectPeriods(b) - getSubjectPeriods(a));

    for (const subject of sortedSubjects) {
        const neededCount = getSubjectPeriods(subject);
        const groupName = getSubjectGroup(subject);
        const students = getGroupStudents(groups, groupName);
        const subWithStudents = { ...subject, students, roomType: getSubjectRoomType(subject) };
        const teacherObj = teachers.find(t => normName(t.name) === normName(subject.teacher));

        for (let k = 0; k < neededCount; k++) {
            const slots = [];
            for (let d = 0; d < workingDays; d++) {
                if (!isTeacherAvailable(teacherObj, d)) continue;
                for (let p = 1; p <= periodsPerDay; p++) {
                    slots.push({ day: d, period: p });
                }
            }
            for (let i = slots.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [slots[i], slots[j]] = [slots[j], slots[i]];
            }

            let bestDay = -1;
            let bestPeriod = -1;
            let bestRoom = null;
            let bestScore = -100000;

            for (const slot of slots) {
                const day = slot.day;
                const period = slot.period;

                const allowMaxSameDay = Math.max(2, Math.ceil(neededCount / Math.max(1, workingDays)));
                if (countSubjectOnDay(assignments, subject.name, groupName, day) >= allowMaxSameDay) continue;
                if (countGroupOnDay(assignments, groupName, day) >= periodsPerDay) continue;
                if (groupHasPeriod(assignments, groupName, day, period)) continue;

                const room = chooseRoom(subWithStudents, assignments, day, period, rooms, externalLookup, students);
                if (!room) continue;

                const candidate = {
                    subject: subject.name,
                    teacher: subject.teacher,
                    group: groupName,
                    room: room.name,
                    dayIndex: day,
                    period
                };

                if (!isValidAssignment(candidate, assignments, teachers, externalLookup)) continue;

                let localScore = 0;
                if (countSubjectOnDay(assignments, subject.name, groupName, day) === 0) localScore += 20;

                const gCount = countGroupOnDay(assignments, groupName, day);
                if (gCount === 0) localScore += 12;
                else if (gCount === 1) localScore += 8;
                else if (gCount === 2) localScore += 4;

                for (const existing of assignments) {
                    if (normName(existing.group) === normName(groupName) && existing.dayIndex === day) {
                        const diff = Math.abs(existing.period - period);
                        if (diff === 1) localScore -= 12;
                        else if (diff === 2) localScore -= 4;
                    }
                }

                localScore += Math.floor(Math.random() * 5);
                if (localScore > bestScore) {
                    bestScore = localScore;
                    bestDay = day;
                    bestPeriod = period;
                    bestRoom = room;
                }
            }

            if (bestDay === -1) {
                return null;
            }

            assignments.push({
                subject: subject.name,
                teacher: subject.teacher,
                group: groupName,
                room: bestRoom.name,
                roomType: bestRoom.type || bestRoom.room_type || getSubjectRoomType(subject),
                dayIndex: bestDay,
                day: DAYS[bestDay],
                period: bestPeriod
            });
        }
    }

    return assignments;
}

/**
 * Conflict-safe greedy scheduler when complete placement isn't possible.
 * Never violates teacher availability, teacher double-booking, cross-scope busy slots,
 * group collisions, or room suitability; leaves unplaceable periods out so validation
 * explains the exact blocker.
 */
function fallbackGenerate(groups, teachers, subjects, rooms, workingDays, periodsPerDay, externalLookup) {
    const assignments = [];
    const sortedSubjects = [...subjects].sort((a, b) => getSubjectPeriods(b) - getSubjectPeriods(a));

    for (const subject of sortedSubjects) {
        const neededCount = getSubjectPeriods(subject);
        const groupName = getSubjectGroup(subject);
        const students = getGroupStudents(groups, groupName);
        const subWithStudents = { ...subject, students, roomType: getSubjectRoomType(subject) };
        const teacherObj = teachers.find(t => normName(t.name) === normName(subject.teacher));

        for (let k = 0; k < neededCount; k++) {
            let placed = false;
            // Prefer days with fewer sessions of same subject for better spread
            const dayOrder = Array.from({ length: workingDays }, (_, d) => d)
                .sort((a, b) => countSubjectOnDay(assignments, subject.name, groupName, a) - countSubjectOnDay(assignments, subject.name, groupName, b));

            for (const d of dayOrder) {
                if (placed) break;
                if (!isTeacherAvailable(teacherObj, d)) continue;

                for (let p = 1; p <= periodsPerDay; p++) {
                    const room = chooseRoom(subWithStudents, assignments, d, p, rooms, externalLookup, students);
                    if (!room) continue;

                    const candidate = {
                        subject: subject.name,
                        teacher: subject.teacher,
                        group: groupName,
                        room: room.name,
                        dayIndex: d,
                        period: p
                    };

                    if (!isValidAssignment(candidate, assignments, teachers, externalLookup)) continue;

                    assignments.push({
                        subject: subject.name,
                        teacher: subject.teacher,
                        group: groupName,
                        room: room.name,
                        roomType: room.type || room.room_type || getSubjectRoomType(subject),
                        dayIndex: d,
                        day: DAYS[d],
                        period: p
                    });
                    placed = true;
                    break;
                }
            }
        }
    }

    return assignments;
}

function diagnoseUnscheduled({ subject, teachers, rooms, groups, timetable, workingDays, periodsPerDay, externalLookup }) {
    const groupName = getSubjectGroup(subject);
    const students = getGroupStudents(groups, groupName);
    const teacherObj = teachers.find(t => normName(t.name) === normName(subject.teacher));
    const roomType = getSubjectRoomType(subject);

    const matchingRooms = rooms.filter(r => isRoomSuitable(subject, r, students));
    if (matchingRooms.length === 0) {
        const rightTypeRooms = rooms.filter(r => lower(r.type) === lower(roomType));
        if (rightTypeRooms.length === 0) {
            return `No "${roomType}" room exists in campus Rooms. Add a ${roomType} with capacity >= ${students || 1}.`;
        }
        return `All "${roomType}" rooms are smaller than ${groupName}'s size (${students} students). Increase room capacity or lower group strength.`;
    }

    let teacherAvailDays = 0;
    for (let d = 0; d < workingDays; d++) {
        if (isTeacherAvailable(teacherObj, d)) teacherAvailDays++;
    }
    if (teacherAvailDays === 0) {
        return `Teacher ${subject.teacher} has no available days inside the ${workingDays}-day working week (${teacherObj?.availability || 'none'}).`;
    }

    let teacherOpenSlots = 0;
    let groupOpenSlots = 0;
    let overlapSlotsWithoutRoom = 0;
    for (let d = 0; d < workingDays; d++) {
        if (!isTeacherAvailable(teacherObj, d)) continue;
        for (let p = 1; p <= periodsPerDay; p++) {
            const tBusyInternal = timetable.some(a => normName(a.teacher) === normName(subject.teacher) && a.dayIndex === d && a.period === p);
            const tBusyExternal = externalLookup?.teacherBusy?.has(`${normName(subject.teacher)}|${d}|${p}`);
            const gBusy = timetable.some(a => normName(a.group) === normName(groupName) && a.dayIndex === d && a.period === p);
            if (!tBusyInternal && !tBusyExternal) teacherOpenSlots++;
            if (!gBusy) groupOpenSlots++;
            if (!tBusyInternal && !tBusyExternal && !gBusy) overlapSlotsWithoutRoom++;
        }
    }

    if (teacherOpenSlots === 0) {
        return `Teacher ${subject.teacher} is booked across all ${teacherAvailDays * periodsPerDay} available slot(s) (including other branches/semesters). Expand teacher availability or reduce load.`;
    }
    if (groupOpenSlots === 0) {
        return `Student group ${groupName} already fills all ${workingDays * periodsPerDay} weekly slots. Increase Periods/Day or reduce periods for ${groupName}.`;
    }
    if (overlapSlotsWithoutRoom === 0) {
        return `No common free slot where both ${subject.teacher} and ${groupName} are free simultaneously. Broaden ${subject.teacher}'s availability (${teacherObj?.availability || 'All'}).`;
    }
    return `All suitable "${roomType}" room(s) (${matchingRooms.map(r => r.name).join(', ')}) are occupied during the remaining mutual free slots for ${subject.teacher} and ${groupName}.`;
}

function validateTimetable({ timetable = [], groups = [], teachers = [], subjects = [], rooms = [], workingDays = 5, periodsPerDay = 6, externalBusySlots = [] }) {
    const conflicts = [];
    const externalLookup = buildExternalBusyLookup(externalBusySlots);

    const byTeacherSlot = new Map();
    const byGroupSlot = new Map();
    const byRoomSlot = new Map();

    for (const item of timetable) {
        const dIdx = item.dayIndex !== undefined ? Number(item.dayIndex) : DAYS.findIndex(d => lower(d) === lower(item.day));
        const p = Number(item.period);
        const dayLabel = item.day || DAYS[dIdx] || `Day ${dIdx + 1}`;

        // 1. Teacher availability
        const teacherObj = teachers.find(t => normName(t.name) === normName(item.teacher));
        if (teacherObj && dIdx >= 0 && !isTeacherAvailable(teacherObj, dIdx)) {
            conflicts.push({
                type: 'TEACHER_UNAVAILABLE',
                severity: 'high',
                message: `Teacher ${item.teacher} is unavailable on ${dayLabel} (available: ${teacherObj.availability}), yet assigned ${item.subject} (${item.group}) at P${p}.`
            });
        }

        // 2. Teacher collision (same scope)
        const tKey = `${normName(item.teacher)}|${dIdx}|${p}`;
        if (byTeacherSlot.has(tKey)) {
            const other = byTeacherSlot.get(tKey);
            conflicts.push({
                type: 'TEACHER_CONFLICT',
                severity: 'high',
                message: `Teacher ${item.teacher} is double-booked on ${dayLabel} P${p} (${other.group} & ${item.group}).`
            });
        } else {
            byTeacherSlot.set(tKey, item);
        }

        // 3. Cross-branch / cross-semester teacher collision
        if (externalLookup.teacherBusy.has(tKey)) {
            const ext = externalLookup.metaByKey.get(`T:${tKey}`);
            conflicts.push({
                type: 'CROSS_SCOPE_TEACHER_CONFLICT',
                severity: 'high',
                message: `Teacher ${item.teacher} already teaches ${ext.subject} (${ext.group}) in ${ext.branch} (${ext.semester}) on ${dayLabel} P${p}.`
            });
        }

        // 4. Student group collision
        const gKey = `${normName(item.group)}|${dIdx}|${p}`;
        if (byGroupSlot.has(gKey)) {
            const other = byGroupSlot.get(gKey);
            conflicts.push({
                type: 'GROUP_CONFLICT',
                severity: 'high',
                message: `Group ${item.group} has overlapping classes on ${dayLabel} P${p} (${other.subject} & ${item.subject}).`
            });
        } else {
            byGroupSlot.set(gKey, item);
        }

        // 5. Room collision
        const rKey = `${normName(item.room)}|${dIdx}|${p}`;
        if (byRoomSlot.has(rKey)) {
            const other = byRoomSlot.get(rKey);
            conflicts.push({
                type: 'ROOM_CONFLICT',
                severity: 'medium',
                message: `Room ${item.room} is double-booked on ${dayLabel} P${p} (${other.group} & ${item.group}).`
            });
        } else {
            byRoomSlot.set(rKey, item);
        }

        if (externalLookup.roomBusy.has(rKey)) {
            const ext = externalLookup.metaByKey.get(`R:${rKey}`);
            conflicts.push({
                type: 'CROSS_SCOPE_ROOM_CONFLICT',
                severity: 'medium',
                message: `Room ${item.room} is already used by ${ext.branch} (${ext.semester}, ${ext.group}) on ${dayLabel} P${p}.`
            });
        }

        // 6. Room suitability
        const roomObj = rooms.find(r => normName(r.name) === normName(item.room));
        const subjObj = subjects.find(s => s.name === item.subject && normName(getSubjectGroup(s)) === normName(item.group));
        const students = getGroupStudents(groups, item.group);
        if (roomObj && subjObj && !isRoomSuitable(subjObj, roomObj, students)) {
            conflicts.push({
                type: 'ROOM_MISMATCH',
                severity: 'medium',
                message: `Room ${item.room} (${roomObj.type}, cap ${roomObj.capacity}) does not fit ${item.subject} for ${item.group} (${getSubjectRoomType(subjObj)}, ${students} students).`
            });
        }
    }

    // 7. Missing / unscheduled subject periods
    const unscheduled = [];
    for (const s of subjects) {
        const groupName = getSubjectGroup(s);
        const required = getSubjectPeriods(s);
        const scheduled = timetable.filter(item => item.subject === s.name && normName(item.group) === normName(groupName)).length;
        if (scheduled < required) {
            unscheduled.push({
                subject: s.name,
                group: groupName,
                teacher: s.teacher,
                roomType: getSubjectRoomType(s),
                required,
                scheduled,
                missingPeriods: required - scheduled,
                reason: diagnoseUnscheduled({
                    subject: s,
                    teachers,
                    rooms,
                    groups,
                    timetable,
                    workingDays,
                    periodsPerDay,
                    externalLookup
                })
            });
        }
    }

    return {
        valid: conflicts.length === 0 && unscheduled.length === 0,
        conflictCount: conflicts.length,
        unscheduledCount: unscheduled.reduce((sum, u) => sum + u.missingPeriods, 0),
        conflicts,
        unscheduled
    };
}

/**
 * Main Optimization Function
 */
function optimizeTimetable({ groups, teachers, subjects, rooms, settings, externalBusySlots = [] }) {
    const workingDays = Math.min(7, Math.max(1, Number(settings?.workingDays || 5)));
    const periodsPerDay = Math.min(12, Math.max(1, Number(settings?.periodsPerDay || 6)));

    if (!groups || groups.length === 0) throw new Error("Please add at least one student group for this branch and semester.");
    if (!teachers || teachers.length === 0) throw new Error("Please add at least one teacher for this branch and semester.");
    if (!subjects || subjects.length === 0) throw new Error("Please add at least one subject for this branch and semester.");
    if (!rooms || rooms.length === 0) throw new Error("Please add at least one room.");

    const externalLookup = buildExternalBusyLookup(externalBusySlots);

    const totalRequiredPeriods = subjects.reduce((sum, s) => sum + getSubjectPeriods(s), 0);
    const maxCapacityPeriods = workingDays * periodsPerDay * groups.length;

    if (totalRequiredPeriods > maxCapacityPeriods) {
        throw new Error(
            `Total required periods (${totalRequiredPeriods}) exceeds timetable slot capacity (${maxCapacityPeriods}). ` +
            `Increase working days or periods per day, or reduce subject weekly periods.`
        );
    }

    let bestSolution = null;
    let bestEval = { score: -1 };
    let validSolutionsCount = 0;

    const maxAttempts = 500;
    const targetSolutions = 50;

    for (let attempt = 0; attempt < maxAttempts && validSolutionsCount < targetSolutions; attempt++) {
        const solution = createSingleSolution(groups, teachers, subjects, rooms, workingDays, periodsPerDay, externalLookup);
        if (!solution) continue;

        validSolutionsCount++;
        const evalMetrics = evaluateSolution(solution, workingDays, rooms, subjects, groups);

        if (!bestSolution || evalMetrics.score > bestEval.score) {
            bestSolution = solution;
            bestEval = evalMetrics;
        }

        if (bestEval.score >= 95) break;
    }

    if (!bestSolution) {
        console.warn("[OPTIMIZER] Strict complete solver reached constraint limit; running conflict-safe partial placement.");
        bestSolution = fallbackGenerate(groups, teachers, subjects, rooms, workingDays, periodsPerDay, externalLookup);
        bestEval = evaluateSolution(bestSolution, workingDays, rooms, subjects, groups);
    }

    let assignmentId = 1;
    const formattedTimetable = bestSolution.map(a => ({
        id: assignmentId++,
        day: a.day,
        dayIndex: a.dayIndex,
        period: a.period,
        subject: a.subject,
        teacher: a.teacher,
        group: a.group,
        room: a.room,
        roomType: a.roomType || (rooms.find(r => normName(r.name) === normName(a.room))?.type || "Classroom")
    }));

    const teacherWorkloads = {};
    teachers.forEach(t => { teacherWorkloads[t.name] = 0; });
    formattedTimetable.forEach(item => {
        teacherWorkloads[item.teacher] = (teacherWorkloads[item.teacher] || 0) + 1;
    });

    const roomUtilization = {};
    rooms.forEach(r => { roomUtilization[r.name] = 0; });
    formattedTimetable.forEach(item => {
        roomUtilization[item.room] = (roomUtilization[item.room] || 0) + 1;
    });

    const periodSummary = subjects.map(s => {
        const gName = getSubjectGroup(s);
        const count = formattedTimetable.filter(item => item.subject === s.name && normName(item.group) === normName(gName)).length;
        const required = getSubjectPeriods(s);
        return {
            group: gName,
            subject: s.name,
            teacher: s.teacher,
            required,
            generated: count,
            pass: count === required
        };
    });

    const validation = validateTimetable({
        timetable: formattedTimetable,
        groups,
        teachers,
        subjects,
        rooms,
        workingDays,
        periodsPerDay,
        externalBusySlots
    });

    return {
        success: true,
        score: bestEval.score,
        metrics: {
            scoreBreakdown: {
                totalScore: bestEval.score,
                spreadScore: bestEval.spread,
                consecutiveScore: bestEval.consecutive,
                workloadScore: bestEval.workload,
                roomScore: bestEval.room
            },
            requiredAssignments: totalRequiredPeriods,
            scheduledAssignments: formattedTimetable.length,
            completionPercentage: totalRequiredPeriods > 0 ? (formattedTimetable.length / totalRequiredPeriods) * 100 : 100,
            teacherWorkloads,
            roomUtilization,
            periodSummary
        },
        validation,
        timetable: formattedTimetable
    };
}

module.exports = {
    DAYS,
    isTeacherAvailable,
    isRoomSuitable,
    optimizeTimetable,
    validateTimetable
};
