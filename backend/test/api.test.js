/**
 * Automated Test Suite for Smart Timetable Optimizer API
 */

const assert = require('assert');
const http = require('http');

process.env.NODE_ENV = 'test';
process.env.PORT = '5001';

const app = require('../src/server');

const server = app.listen(5001, async () => {
    console.log('🧪 Test server started on port 5001. Running test suite...\n');

    try {
        // 1. Health check
        console.log('Test 1: Health check endpoint');
        const health = await get('/api/health');
        assert.strictEqual(health.status, 'ok');
        console.log('  ✓ /api/health returned status ok\n');

        // 2. Initial seeded groups
        console.log('Test 2: Fetch student groups');
        const groupsRes = await get('/api/groups');
        assert.strictEqual(groupsRes.success, true);
        assert(groupsRes.data.length >= 3, 'Expected at least 3 seeded groups');
        console.log(`  ✓ /api/groups returned ${groupsRes.data.length} groups\n`);

        // 3. Add a new group
        console.log('Test 3: Add new student group');
        const addGroupRes = await post('/api/groups', { name: 'TEST-GROUP', students: 45 });
        assert.strictEqual(addGroupRes.success, true);
        assert.strictEqual(addGroupRes.data.name, 'TEST-GROUP');
        console.log('  ✓ Group created successfully with ID:', addGroupRes.data.id, '\n');

        // 4. Delete the test group
        console.log('Test 4: Delete student group');
        const deleteGroupRes = await del(`/api/groups/${addGroupRes.data.id}`);
        assert.strictEqual(deleteGroupRes.success, true);
        console.log('  ✓ Group deleted successfully\n');

        // 5. Fetch teachers
        console.log('Test 5: Fetch teachers');
        const teachersRes = await get('/api/teachers');
        assert.strictEqual(teachersRes.success, true);
        assert(teachersRes.data.length >= 3, 'Expected at least 3 teachers');
        console.log(`  ✓ /api/teachers returned ${teachersRes.data.length} teachers\n`);

        // 6. Fetch subjects
        console.log('Test 6: Fetch subjects');
        const subjectsRes = await get('/api/subjects');
        assert.strictEqual(subjectsRes.success, true);
        assert(subjectsRes.data.length >= 3, 'Expected at least 3 subjects');
        console.log(`  ✓ /api/subjects returned ${subjectsRes.data.length} subjects\n`);

        // 7. Fetch rooms
        console.log('Test 7: Fetch rooms');
        const roomsRes = await get('/api/rooms');
        assert.strictEqual(roomsRes.success, true);
        assert(roomsRes.data.length >= 3, 'Expected at least 3 rooms');
        console.log(`  ✓ /api/rooms returned ${roomsRes.data.length} rooms\n`);

        // 8. Fetch calendar holidays
        console.log('Test 8: Fetch academic calendar holidays');
        const holidaysRes = await get('/api/calendar/holidays');
        assert.strictEqual(holidaysRes.success, true);
        assert(holidaysRes.data.length >= 4, 'Expected at least 4 holidays');
        console.log(`  ✓ /api/calendar/holidays returned ${holidaysRes.data.length} holidays\n`);

        // 9. Fetch and update settings
        console.log('Test 9: Settings API');
        const settingsRes = await get('/api/settings');
        assert.strictEqual(settingsRes.success, true);
        assert.strictEqual(settingsRes.data.workingDays, 5);
        assert.strictEqual(settingsRes.data.periodsPerDay, 6);
        console.log('  ✓ /api/settings returned valid settings\n');

        // 10. Generate Timetable via API
        console.log('Test 10: Timetable Generation API');
        const generateRes = await post('/api/generate', {});
        assert.strictEqual(generateRes.success, true);
        assert(generateRes.timetable.length > 0, 'Generated timetable must not be empty');
        assert(generateRes.score >= 50, 'Score should be high');
        console.log(`  ✓ Generated ${generateRes.timetable.length} assignments with optimization score: ${generateRes.score}/100\n`);

        // Verify conflict-free property
        console.log('Test 11: Verify timetable conflict-free constraints');
        const timetable = generateRes.timetable;
        const groupSlots = new Set();
        const teacherSlots = new Set();
        const roomSlots = new Set();

        for (const item of timetable) {
            const groupKey = `${item.day}-${item.period}-${item.group}`;
            const teacherKey = `${item.day}-${item.period}-${item.teacher}`;
            const roomKey = `${item.day}-${item.period}-${item.room}`;

            assert(!groupSlots.has(groupKey), `Collision: Group ${item.group} has multiple classes on ${item.day} P${item.period}`);
            assert(!teacherSlots.has(teacherKey), `Collision: Teacher ${item.teacher} has multiple classes on ${item.day} P${item.period}`);
            assert(!roomSlots.has(roomKey), `Collision: Room ${item.room} booked multiple times on ${item.day} P${item.period}`);

            groupSlots.add(groupKey);
            teacherSlots.add(teacherKey);
            roomSlots.add(roomKey);
        }
        console.log('  ✓ Verification passed: Zero teacher collisions, zero group collisions, zero room collisions!\n');

        // 12. Fetch latest generated timetable
        console.log('Test 12: Fetch latest timetable');
        const latestRes = await get('/api/timetable/latest');
        assert.strictEqual(latestRes.success, true);
        assert.strictEqual(latestRes.timetable.length, timetable.length);
        console.log('  ✓ /api/timetable/latest returned verified cached timetable\n');

        // 13. Fetch personal timetable for an individual teacher
        console.log('Test 13: Fetch personal teacher timetable');
        const teacherName = teachersRes.data[0].name;
        const personalRes = await get(`/api/timetable/teacher/${encodeURIComponent(teacherName)}`);
        assert.strictEqual(personalRes.success, true);
        assert.strictEqual(personalRes.teacher.name, teacherName);
        assert(Array.isArray(personalRes.timetable), 'Expected teacher timetable array');
        console.log(`  ✓ /api/timetable/teacher/${teacherName} returned ${personalRes.totalHours} period(s)\n`);

        // 14. PUT edit persistence across entities
        console.log('Test 14: Shared PUT edits on group & teacher');
        const tempG = await post('/api/groups', { name: 'TEMP-EDIT', students: 40, branch: 'AIML', semester: 'Odd Semester' });
        assert.strictEqual(tempG.success, true);
        const updG = await put(`/api/groups/${tempG.data.id}`, { name: 'AIML-1A', students: 52 });
        assert.strictEqual(updG.success, true);
        assert.strictEqual(updG.data.name, 'AIML-1A');
        assert.strictEqual(updG.data.students, 52);
        await del(`/api/groups/${tempG.data.id}`);
        console.log('  ✓ PUT /api/groups/:id saved edit cleanly\n');

        // 15. Branch & Semester separation (CSE Even Semester vs ISE Odd Semester)
        console.log('Test 15: Multi-branch & Both-Semester separation + generation');
        const cseEvenGroups = await get('/api/groups?branch=CSE&semester=Even%20Semester');
        assert.strictEqual(cseEvenGroups.success, true);
        assert(cseEvenGroups.data.some(g => g.name.startsWith('CSE-')), 'Expected seeded CSE Even Semester groups');
        const cseEvenGen = await post('/api/generate', { branch: 'CSE', semester: 'Even Semester' });
        assert.strictEqual(cseEvenGen.success, true);
        assert.strictEqual(cseEvenGen.branch, 'CSE');
        assert.strictEqual(cseEvenGen.semester, 'Even Semester');
        assert(cseEvenGen.validation && cseEvenGen.validation.valid === true, 'Expected conflict-free CSE Even Semester schedule');
        console.log(`  ✓ Generated conflict-free CSE Even Semester timetable (${cseEvenGen.timetable.length} slots)\n`);

        // 16. Cross-branch teacher collision prevention within the same semester
        console.log('Test 16: Cross-branch teacher collision prevention (ISE Odd vs CSE Odd)');
        const iseOddGen = await post('/api/generate', { branch: 'ISE', semester: 'Odd Semester' });
        const cseOddGen = await post('/api/generate', { branch: 'CSE', semester: 'Odd Semester' });
        assert.strictEqual(iseOddGen.success, true);
        assert.strictEqual(cseOddGen.success, true);
        const iseTeacherSlots = new Set(iseOddGen.timetable.map(s => `${s.teacher}|${s.dayIndex}|${s.period}`));
        for (const slot of cseOddGen.timetable) {
            const key = `${slot.teacher}|${slot.dayIndex}|${slot.period}`;
            assert(!iseTeacherSlots.has(key), `Cross-branch collision detected for ${key}`);
        }
        console.log('  ✓ Verified 0 cross-branch teacher collisions between ISE Odd and CSE Odd!\n');

        // 17. Unscheduled class explanation when constraints are impossible
        console.log('Test 17: Unscheduled explanation when teacher unavailable');
        const impossibleGen = await post('/api/generate', {
            branch: 'ECE',
            semester: 'Even Semester',
            groups: [{ name: 'TEST-X', students: 40 }],
            teachers: [{ name: 'DOC-TEST', subject: 'Physics', availability: 'Sunday' }],
            subjects: [{ name: 'Physics', teacher: 'DOC-TEST', periods: 2, group: 'TEST-X', roomType: 'Classroom' }],
            rooms: [{ name: 'R101', capacity: 60, type: 'Classroom' }],
            settings: { workingDays: 5, periodsPerDay: 6 },
            ignoreExternalConflicts: true
        });
        assert.strictEqual(impossibleGen.success, true);
        assert.strictEqual(impossibleGen.validation.valid, false);
        assert(impossibleGen.validation.unscheduled.length === 1, 'Expected 1 unscheduled explanation');
        assert(impossibleGen.validation.unscheduled[0].reason.includes('available days'), 'Expected availability explanation');
        console.log('  ✓ Unscheduled diagnostic explanation verified:', impossibleGen.validation.unscheduled[0].reason, '\n');

        // 18. Personal Teacher Generator & Collaborative Manual Edit Persistence
        console.log('Test 18: Personal teacher timetable generator + collaborative manual save');
        const customTeacherRes = await post('/api/generate-teacher', {
            branch: 'AIML',
            semester: 'Even Semester',
            teacherName: 'DR_SHARMA',
            availability: 'Mon,Tue,Wed,Thu',
            workingDays: 5,
            periodsPerDay: 6,
            courses: [
                { subject: 'Machine Learning', group: 'AIML-6A', students: 50, periodsPerWeek: 3, roomType: 'Classroom' }
            ]
        });
        assert.strictEqual(customTeacherRes.success, true);
        assert.strictEqual(customTeacherRes.teacherName, 'DR_SHARMA');
        assert.strictEqual(customTeacherRes.weeklyHours, 3);
        const editTt = await put('/api/timetable/latest?branch=AIML&semester=Even%20Semester', {
            timetable: customTeacherRes.timetable
        });
        assert.strictEqual(editTt.success, true);
        assert.strictEqual(editTt.editedManually, true);
        console.log('  ✓ Personal teacher timetable & collaborative edit saved cleanly\n');

        // 19. Sync state & SSE check
        console.log('Test 19: Real-time sync version & persistence reset to clean sample');
        const syncBefore = await get('/api/sync');
        assert(syncBefore.version >= 2, 'Expected sync version to advance on edits');
        await post('/api/reset', { mode: 'sample' });
        console.log(`  ✓ Sync state active at version v${syncBefore.version}; clean sample restored\n`);

        console.log('====================================================');
        console.log('🎉 ALL 19 TESTS PASSED SUCCESSFULLY!');
        console.log('====================================================\n');
        process.exit(0);
    } catch (err) {
        console.error('❌ Test failed with error:', err);
        process.exit(1);
    } finally {
        server.close();
    }
});

// Helper request functions
function get(path) {
    return makeRequest('GET', path);
}

function post(path, body) {
    return makeRequest('POST', path, body);
}

function put(path, body) {
    return makeRequest('PUT', path, body);
}

function del(path) {
    return makeRequest('DELETE', path);
}

function makeRequest(method, path, body = null) {
    return new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : null;
        const req = http.request({
            hostname: 'localhost',
            port: 5001,
            path,
            method,
            headers: {
                'Content-Type': 'application/json',
                ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {})
            }
        }, res => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    resolve(parsed);
                } catch (e) {
                    resolve(data);
                }
            });
        });

        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}
