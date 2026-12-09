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

        console.log('====================================================');
        console.log('🎉 ALL 13 TESTS PASSED SUCCESSFULLY!');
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
