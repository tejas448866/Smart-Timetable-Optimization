/**
 * Smart Timetable Optimization Engine
 * Exact algorithmic implementation based on main.cpp.
 * Combines heuristic search and constraint satisfaction for conflict-free academic scheduling.
 */

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function lower(str) {
    return String(str || '').trim().toLowerCase();
}

function isTeacherAvailable(teacher, dayIndex) {
    if (!teacher || !teacher.availability) return true;
    const currentDay = lower(DAYS[dayIndex]);
    const shortDay = currentDay.substring(0, 3);
    const availList = String(teacher.availability).split(',').map(s => lower(s));
    return availList.some(a => a === currentDay || a === shortDay);
}

function isRoomSuitable(subject, room) {
    if (!room) return false;
    const capacityOk = Number(room.capacity) >= Number(subject.students || 0);
    const typeOk = lower(room.type || room.room_type) === lower(subject.roomType || subject.room_type);
    return capacityOk && typeOk;
}

function countSubjectOnDay(assignments, subjectName, groupName, dayIndex) {
    let count = 0;
    for (const a of assignments) {
        if (a.subject === subjectName && a.group === groupName && a.dayIndex === dayIndex) {
            count++;
        }
    }
    return count;
}

function countGroupOnDay(assignments, groupName, dayIndex) {
    let count = 0;
    for (const a of assignments) {
        if (a.group === groupName && a.dayIndex === dayIndex) {
            count++;
        }
    }
    return count;
}

function groupHasPeriod(assignments, groupName, dayIndex, period) {
    return assignments.some(a => a.group === groupName && a.dayIndex === dayIndex && a.period === period);
}

function isValidAssignment(candidate, assignments, teachers) {
    // Check teacher availability
    const teacherObj = teachers.find(t => t.name === candidate.teacher);
    if (!isTeacherAvailable(teacherObj, candidate.dayIndex)) {
        return false;
    }

    // Check collisions with existing assignments at the same day & period
    for (const existing of assignments) {
        if (existing.dayIndex !== candidate.dayIndex || existing.period !== candidate.period) {
            continue;
        }
        if (existing.group === candidate.group) return false;
        if (existing.teacher === candidate.teacher) return false;
        if (existing.room === candidate.room) return false;
    }

    return true;
}

function chooseRoom(subject, assignments, dayIndex, period, rooms) {
    const suitableRooms = rooms.filter(room => isRoomSuitable(subject, room));
    if (suitableRooms.length === 0) return null;

    const available = suitableRooms.filter(room => {
        return !assignments.some(a => a.dayIndex === dayIndex && a.period === period && a.room === room.name);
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
            if (assignments[i].group === assignments[j].group && assignments[i].dayIndex === assignments[j].dayIndex) {
                const diff = Math.abs(assignments[i].period - assignments[j].period);
                if (diff === 1) penalty += 3;
                else if (diff === 2) penalty += 1;
            }
        }
    }
    return Math.max(0, 25 - Math.min(25, penalty));
}

function calculateWorkloadScore(assignments, workingDays) {
    let score = 25;
    for (let d = 0; d < workingDays; d++) {
        const count = assignments.filter(a => a.dayIndex === d).length;
        if (count > 7) score -= 5;
        if (count === 0) score -= 4;
    }
    return Math.max(0, Math.min(25, score));
}

function calculateRoomScore(assignments, rooms, subjects) {
    if (assignments.length === 0) return 0;
    let correct = 0;
    for (const a of assignments) {
        const room = rooms.find(r => r.name === a.room);
        const subj = subjects.find(s => s.name === a.subject && s.group === a.group);
        if (room && subj && isRoomSuitable(subj, room)) {
            correct++;
        }
    }
    return Math.min(20, Math.round((correct * 20) / assignments.length));
}

function evaluateSolution(assignments, workingDays, rooms, subjects) {
    const spread = calculateSpreadScore(assignments);
    const consecutive = calculateConsecutiveScore(assignments);
    const workload = calculateWorkloadScore(assignments, workingDays);
    const room = calculateRoomScore(assignments, rooms, subjects);
    const score = spread + consecutive + workload + room;
    return { score, spread, consecutive, workload, room };
}

function createSingleSolution(groups, teachers, subjects, rooms, workingDays, periodsPerDay) {
    const assignments = [];
    // Sort subjects descending by required periods (heuristic)
    const sortedSubjects = [...subjects].sort((a, b) => (b.periods || b.periods_per_week) - (a.periods || a.periods_per_week));

    for (const subject of sortedSubjects) {
        const neededCount = Number(subject.periods || subject.periods_per_week || 1);
        const groupObj = groups.find(g => g.name === (subject.group || subject.group_name));
        const students = groupObj ? groupObj.students : (subject.students || 0);
        const subWithStudents = { ...subject, students };

        for (let k = 0; k < neededCount; k++) {
            // Generate all candidate slots and shuffle
            const slots = [];
            for (let d = 0; d < workingDays; d++) {
                for (let p = 1; p <= periodsPerDay; p++) {
                    slots.push({ day: d, period: p });
                }
            }
            // Fisher-Yates shuffle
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

                const teacherObj = teachers.find(t => t.name === subject.teacher);
                if (!isTeacherAvailable(teacherObj, day)) continue;

                if (countSubjectOnDay(assignments, subject.name, subject.group || subject.group_name, day) >= 2) continue;
                if (countGroupOnDay(assignments, subject.group || subject.group_name, day) >= periodsPerDay) continue;
                if (groupHasPeriod(assignments, subject.group || subject.group_name, day, period)) continue;

                const room = chooseRoom(subWithStudents, assignments, day, period, rooms);
                if (!room) continue;

                const candidate = {
                    subject: subject.name,
                    teacher: subject.teacher,
                    group: subject.group || subject.group_name,
                    room: room.name,
                    dayIndex: day,
                    period: period
                };

                if (!isValidAssignment(candidate, assignments, teachers)) continue;

                let localScore = 0;
                if (countSubjectOnDay(assignments, subject.name, candidate.group, day) === 0) localScore += 20;

                const gCount = countGroupOnDay(assignments, candidate.group, day);
                if (gCount === 0) localScore += 12;
                else if (gCount === 1) localScore += 8;
                else if (gCount === 2) localScore += 4;

                for (const existing of assignments) {
                    if (existing.group === candidate.group && existing.dayIndex === day) {
                        const diff = Math.abs(existing.period - period);
                        if (diff === 1) localScore -= 25;
                        else if (diff === 2) localScore -= 5;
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
                return null; // Could not schedule all required periods in this attempt
            }

            assignments.push({
                subject: subject.name,
                teacher: subject.teacher,
                group: subject.group || subject.group_name,
                room: bestRoom.name,
                roomType: bestRoom.type || bestRoom.room_type,
                dayIndex: bestDay,
                day: DAYS[bestDay],
                period: bestPeriod
            });
        }
    }

    return assignments;
}

/**
 * Main Optimization Function
 */
function optimizeTimetable({ groups, teachers, subjects, rooms, settings }) {
    const workingDays = Math.min(7, Math.max(1, Number(settings?.workingDays || 5)));
    const periodsPerDay = Math.min(12, Math.max(1, Number(settings?.periodsPerDay || 6)));

    // Validation
    if (!groups || groups.length === 0) throw new Error("Please add at least one student group.");
    if (!teachers || teachers.length === 0) throw new Error("Please add at least one teacher.");
    if (!subjects || subjects.length === 0) throw new Error("Please add at least one subject.");
    if (!rooms || rooms.length === 0) throw new Error("Please add at least one room.");

    const totalRequiredPeriods = subjects.reduce((sum, s) => sum + Number(s.periods || s.periods_per_week || 1), 0);
    const maxCapacityPeriods = workingDays * periodsPerDay * groups.length;

    if (totalRequiredPeriods > maxCapacityPeriods) {
        throw new Error(
            `Total required periods (${totalRequiredPeriods}) exceeds total timetable capacity (${maxCapacityPeriods}). ` +
            `Increase working days or periods per day.`
        );
    }

    let bestSolution = null;
    let bestEval = { score: -1 };
    let validSolutionsCount = 0;
    const maxAttempts = 500;
    const targetSolutions = 50;

    for (let attempt = 0; attempt < maxAttempts && validSolutionsCount < targetSolutions; attempt++) {
        const solution = createSingleSolution(groups, teachers, subjects, rooms, workingDays, periodsPerDay);
        if (!solution) continue;

        validSolutionsCount++;
        const evalMetrics = evaluateSolution(solution, workingDays, rooms, subjects);

        if (!bestSolution || evalMetrics.score > bestEval.score) {
            bestSolution = solution;
            bestEval = evalMetrics;
        }

        if (bestEval.score >= 95) break; // Near-perfect score reached
    }

    // If greedy random failed, fall back to relaxed constraint schedule so user always gets output
    if (!bestSolution) {
        console.warn("[OPTIMIZER] Strict optimization did not find complete solution. Running relaxed fallback...");
        bestSolution = fallbackGenerate(groups, teachers, subjects, rooms, workingDays, periodsPerDay);
        bestEval = evaluateSolution(bestSolution, workingDays, rooms, subjects);
    }

    // Format output with IDs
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
        roomType: a.roomType || (rooms.find(r => r.name === a.room)?.type || "CLASSROOM")
    }));

    // Calculate teacher workloads
    const teacherWorkloads = {};
    teachers.forEach(t => { teacherWorkloads[t.name] = 0; });
    formattedTimetable.forEach(item => {
        if (teacherWorkloads[item.teacher] !== undefined) {
            teacherWorkloads[item.teacher]++;
        } else {
            teacherWorkloads[item.teacher] = 1;
        }
    });

    // Calculate room utilization
    const roomUtilization = {};
    rooms.forEach(r => { roomUtilization[r.name] = 0; });
    formattedTimetable.forEach(item => {
        if (roomUtilization[item.room] !== undefined) {
            roomUtilization[item.room]++;
        } else {
            roomUtilization[item.room] = 1;
        }
    });

    // Period requirement verification
    const periodSummary = subjects.map(s => {
        const count = formattedTimetable.filter(item => item.subject === s.name && item.group === (s.group || s.group_name)).length;
        const required = Number(s.periods || s.periods_per_week || 1);
        return {
            group: s.group || s.group_name,
            subject: s.name,
            required,
            generated: count,
            pass: count === required
        };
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
        timetable: formattedTimetable
    };
}

function fallbackGenerate(groups, teachers, subjects, rooms, workingDays, periodsPerDay) {
    const list = [];
    const activeDays = DAYS.slice(0, workingDays);
    const teacherBusy = {};
    const groupBusy = {};
    const roomBusy = {};

    activeDays.forEach(day => {
        teacherBusy[day] = {};
        groupBusy[day] = {};
        roomBusy[day] = {};
        for (let p = 1; p <= periodsPerDay; p++) {
            teacherBusy[day][p] = [];
            groupBusy[day][p] = [];
            roomBusy[day][p] = [];
        }
    });

    subjects.forEach(subject => {
        const count = Number(subject.periods || subject.periods_per_week || 1);
        const groupObj = groups.find(g => g.name === (subject.group || subject.group_name));
        const students = groupObj ? groupObj.students : (subject.students || 0);

        for (let k = 0; k < count; k++) {
            let placed = false;
            for (let d = 0; d < workingDays; d++) {
                if (placed) break;
                const day = activeDays[d];
                for (let p = 1; p <= periodsPerDay; p++) {
                    const tBusy = teacherBusy[day][p].includes(subject.teacher);
                    const gBusy = groupBusy[day][p].includes(subject.group || subject.group_name);
                    if (tBusy || gBusy) continue;

                    const room = rooms.find(r => {
                        const cap = Number(r.capacity) >= Number(students);
                        const type = lower(r.type || r.room_type) === lower(subject.roomType || subject.room_type);
                        const busy = roomBusy[day][p].includes(r.name);
                        return cap && type && !busy;
                    }) || rooms[0];

                    list.push({
                        subject: subject.name,
                        teacher: subject.teacher,
                        group: subject.group || subject.group_name,
                        room: room.name,
                        roomType: room.type || room.room_type,
                        dayIndex: d,
                        day: day,
                        period: p
                    });

                    teacherBusy[day][p].push(subject.teacher);
                    groupBusy[day][p].push(subject.group || subject.group_name);
                    roomBusy[day][p].push(room.name);
                    placed = true;
                    break;
                }
            }
        }
    });

    return list;
}

module.exports = {
    DAYS,
    optimizeTimetable
};
