/**
 * Smart Timetable Optimizer — Collaborative Shared Frontend Controller
 * Dual-Color Blue & Cream Edition • Multi-Branch • Odd/Even Semesters • Real-Time SSE Sync
 */

const API_BASE = window.API_BASE_URL || '';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PERIOD_TIMES = [
  '9:00 AM - 10:00 AM',
  '10:00 AM - 11:00 AM',
  '11:15 AM - 12:15 PM',
  '12:15 PM - 1:15 PM',
  '2:00 PM - 3:00 PM',
  '3:00 PM - 4:00 PM',
  '4:00 PM - 5:00 PM',
  '5:00 PM - 6:00 PM',
  '6:00 PM - 7:00 PM',
  '7:00 PM - 8:00 PM',
  '8:00 PM - 9:00 PM',
  '9:00 PM - 10:00 PM'
];

// Active workspace view scope
let activeBranch = localStorage.getItem('sto_branch') || 'ISE';
let activeSemester = localStorage.getItem('sto_semester') || 'Odd Semester';

// Shared database state mirrors
let groups = [];
let teachers = [];
let subjects = [];
let rooms = [];
let allBranchTeachers = [];
let allSavedTimetables = [];
let academicHolidays = {};
let generatedTimetable = [];
let latestResultData = null;

// Sync & connection state
let backendAvailable = false;
let currentSyncVersion = 1;
let lastSelfMutationVersion = 0;
let eventSource = null;
let syncPollTimer = null;
let modalContext = null;

// Personal teacher & calendar view state
let selectedPersonalTeacher = '';
let calendarCurrentDate = new Date();
let selectedCalendarDate = null;

const CALENDAR_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function scopeQuery(extra = {}) {
  const params = new URLSearchParams({
    branch: activeBranch,
    semester: activeSemester,
    ...extra
  });
  return params.toString();
}

// =============================================================
// Save Status, Live Sync Status & Error Handling
// =============================================================
function setSaveStatus(state, text) {
  const badge = document.getElementById('saveStatusBadge');
  const label = document.getElementById('saveStatusText');
  if (!badge || !label) return;
  badge.className = `status-pill status-${state}`;
  label.textContent = text;
}

function updateBackendStatus(status, text) {
  const badge = document.getElementById('backendStatusBadge');
  const label = document.getElementById('backendStatusText');
  if (!badge || !label) return;
  badge.className = `status-pill status-${status}`;
  label.textContent = text;
}

function showSaveError(message) {
  setSaveStatus('error', '⚠ Save Failed');
  const banner = document.getElementById('globalSaveErrorBanner');
  const text = document.getElementById('globalSaveErrorText');
  if (banner && text) {
    text.textContent = `⚠ Save failed: ${message} Your inputs were kept so you can retry.`;
    banner.classList.remove('hidden');
  }
  showToast(`Save error: ${message}`, 'error');
}

function hideSaveError() {
  const banner = document.getElementById('globalSaveErrorBanner');
  if (banner) banner.classList.add('hidden');
  setSaveStatus('saved', '✓ Saved to Shared DB');
}

function showToast(message, type = 'info') {
  const toast = document.getElementById('toastNotification');
  if (!toast) return;
  toast.textContent = message;
  toast.className = `toast toast-${type}`;
  toast.classList.remove('hidden');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3800);
}

function updateSyncBadge(version) {
  if (version) currentSyncVersion = Number(version);
  const el = document.getElementById('syncVersionLabel');
  if (el) el.textContent = `Sync v${currentSyncVersion}`;
}

function startLiveSync() {
  if (eventSource) {
    try { eventSource.close(); } catch {}
    eventSource = null;
  }
  if (syncPollTimer) {
    clearInterval(syncPollTimer);
    syncPollTimer = null;
  }

  if (typeof EventSource !== 'undefined') {
    try {
      eventSource = new EventSource(`${API_BASE}/api/events`);
      eventSource.addEventListener('connected', ev => {
        try {
          const data = JSON.parse(ev.data);
          updateSyncBadge(data.version || currentSyncVersion);
          updateBackendStatus('connected', 'Live Sync Connected');
        } catch {}
      });
      eventSource.addEventListener('sync', async ev => {
        try {
          const data = JSON.parse(ev.data);
          const nextV = Number(data.version || 0);
          if (nextV > currentSyncVersion) {
            const wasOwnMutation = nextV === lastSelfMutationVersion;
            updateSyncBadge(nextV);
            if (!wasOwnMutation) {
              await reloadScopeData(false);
              showToast(`Updated by collaborator (Sync v${nextV})`, 'info');
            }
          }
        } catch {}
      });
      eventSource.onerror = () => {
        updateBackendStatus('connecting', 'Reconnecting Sync...');
      };
    } catch {
      // Polling fallback below handles sync
    }
  }

  // Periodic sync fallback (for serverless proxies / buffered SSE environments)
  syncPollTimer = setInterval(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/sync`);
      if (!res.ok) return;
      const state = await res.json();
      if (state.version && Number(state.version) > currentSyncVersion) {
        updateSyncBadge(state.version);
        await reloadScopeData(false);
        showToast(`Synced shared changes (v${state.version})`, 'info');
      }
      updateBackendStatus('connected', 'Live Sync Connected');
    } catch {
      updateBackendStatus('error', 'Sync Offline');
    }
  }, 10000);
}

async function manualSyncRefresh() {
  setSaveStatus('saving', '↻ Syncing...');
  await reloadScopeData(true);
  setSaveStatus('saved', '✓ Saved to Shared DB');
  showToast(`Synced ${activeBranch} (${activeSemester}) cleanly.`, 'success');
}

// =============================================================
// Navigation & Scope Selector
// =============================================================
function showSection(sectionId) {
  document.querySelectorAll('.section').forEach(section => {
    section.classList.add('hidden');
  });
  const target = document.getElementById(sectionId);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.remove('active');
    const handler = btn.getAttribute('onclick') || '';
    if (handler.includes(`'${sectionId}'`)) {
      btn.classList.add('active');
    }
  });

  if (sectionId === 'calendar') {
    generateAcademicCalendar();
    displayHolidayList();
    if (selectedCalendarDate) {
      displayDateWiseTimetable(new Date(`${selectedCalendarDate}T00:00:00`));
    }
  }

  if (sectionId === 'teacherTimetable') {
    renderTeacherTimetableSection();
  }
}

function updateScopeUI() {
  localStorage.setItem('sto_branch', activeBranch);
  localStorage.setItem('sto_semester', activeSemester);

  const branchSel = document.getElementById('activeBranchSelect');
  if (branchSel) branchSel.value = activeBranch;

  const oddBtn = document.getElementById('semOddBtn');
  const evenBtn = document.getElementById('semEvenBtn');
  if (oddBtn) oddBtn.classList.toggle('active', activeSemester === 'Odd Semester');
  if (evenBtn) evenBtn.classList.toggle('active', activeSemester === 'Even Semester');

  const labelText = `Active: ${activeBranch} • ${activeSemester}`;
  const chip = document.getElementById('activeScopeLabel');
  if (chip) chip.textContent = labelText;

  const dashScope = document.getElementById('dashboardScopeTitle');
  if (dashScope) dashScope.textContent = `${activeBranch} • ${activeSemester}`;

  const demoScope = document.getElementById('demoScopeName');
  if (demoScope) demoScope.textContent = `${activeBranch} — ${activeSemester}`;

  const ptB = document.getElementById('ptBranch');
  const ptS = document.getElementById('ptSemester');
  if (ptB && !ptB.dataset.userEdited) ptB.value = activeBranch;
  if (ptS && !ptS.dataset.userEdited) ptS.value = activeSemester;
}

async function onScopeChange() {
  const branchSel = document.getElementById('activeBranchSelect');
  if (branchSel) activeBranch = branchSel.value;
  updateScopeUI();
  setSaveStatus('saving', '↻ Loading Scope...');
  await reloadScopeData(false);
  setSaveStatus('saved', '✓ Saved to Shared DB');
}

async function setActiveSemester(sem) {
  if (activeSemester === sem) return;
  activeSemester = sem;
  updateScopeUI();
  setSaveStatus('saving', '↻ Loading Semester...');
  await reloadScopeData(false);
  setSaveStatus('saved', '✓ Saved to Shared DB');
}

// =============================================================
// App Bootstrap & Data Loading
// =============================================================
async function initAppData() {
  updateScopeUI();
  updateBackendStatus('connecting', 'Connecting...');
  try {
    const healthRes = await fetch(`${API_BASE}/api/health?${scopeQuery()}`);
    if (!healthRes.ok) throw new Error('API health check failed');
    const health = await healthRes.json();
    backendAvailable = true;
    updateSyncBadge(health.syncVersion || 1);
    updateBackendStatus('connected', 'Live Sync Connected');
    setSaveStatus('saved', '✓ Saved to Shared DB');

    await reloadScopeData(false);
    startLiveSync();
  } catch (err) {
    backendAvailable = false;
    updateBackendStatus('error', 'Offline Mode');
    showSaveError(`Unable to connect to shared server (${err.message}).`);
  }

  generateAcademicCalendar();
  if (!selectedCalendarDate) showDefaultCalendarMessage();
}

async function reloadScopeData(includeHealth = false) {
  if (includeHealth) {
    try {
      const h = await fetch(`${API_BASE}/api/sync`).then(r => r.json());
      if (h.version) updateSyncBadge(h.version);
    } catch {}
  }

  await Promise.all([
    fetchGroups(),
    fetchTeachers(),
    fetchSubjects(),
    fetchRooms(),
    fetchSettings(),
    fetchHolidays(),
    fetchLatestTimetable(),
    fetchCrossBranchContext()
  ]);

  updateDashboard();
  renderTeacherTimetableSection();
  if (selectedCalendarDate) {
    displayDateWiseTimetable(new Date(`${selectedCalendarDate}T00:00:00`));
  }
}

async function fetchCrossBranchContext() {
  try {
    const [tRes, allTtRes] = await Promise.all([
      fetch(`${API_BASE}/api/teachers?branch=ALL&semester=ALL`).then(r => r.json()),
      fetch(`${API_BASE}/api/timetable/latest?all=true`).then(r => r.json())
    ]);
    if (tRes.success && Array.isArray(tRes.data)) {
      allBranchTeachers = tRes.data;
    }
    if (allTtRes.success && Array.isArray(allTtRes.timetables)) {
      allSavedTimetables = allTtRes.timetables;
    }
  } catch (err) {
    console.warn('Could not load cross-branch overview:', err.message);
  }
}

function updateDashboard() {
  const s = document.getElementById('studentCount');
  const t = document.getElementById('teacherCount');
  const sub = document.getElementById('subjectCount');
  const r = document.getElementById('roomCount');
  if (s) s.textContent = groups.length;
  if (t) t.textContent = teachers.length;
  if (sub) sub.textContent = subjects.length;
  if (r) r.textContent = rooms.length;

  const preflight = document.getElementById('generatePreflightInfo');
  if (preflight) {
    const totalPeriods = subjects.reduce((sum, x) => sum + Number(x.periodsPerWeek || x.periods || 0), 0);
    preflight.innerHTML = `<span>${escapeHtml(activeBranch)} • ${escapeHtml(activeSemester)} — ${groups.length} group(s), ${teachers.length} teacher(s), ${subjects.length} subject(s) (${totalPeriods} weekly periods)</span>`;
  }
}

// =============================================================
// Shared Save Helper (Never Discards Failed Edits)
// =============================================================
async function apiMutate(url, method, body, successToast) {
  setSaveStatus('saving', '↻ Saving...');
  try {
    const res = await fetch(`${API_BASE}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json();
    if (!res.ok || data.success === false) {
      throw new Error(data.error || `Server returned ${res.status}`);
    }
    if (data.syncVersion) {
      lastSelfMutationVersion = Number(data.syncVersion);
      updateSyncBadge(data.syncVersion);
    }
    hideSaveError();
    if (successToast) showToast(successToast, 'success');
    return data;
  } catch (err) {
    showSaveError(err.message);
    return null;
  }
}

// =============================================================
// STUDENT GROUPS CRUD + INLINE EDIT
// =============================================================
async function fetchGroups() {
  try {
    const res = await fetch(`${API_BASE}/api/groups?${scopeQuery()}`);
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      groups = json.data;
      displayGroups();
    }
  } catch (err) {
    console.error('Error fetching groups:', err);
  }
}

async function addGroup() {
  const nameInput = document.getElementById('groupName');
  const countInput = document.getElementById('groupCount');
  const name = nameInput.value.trim().toUpperCase();
  const students = Number(countInput.value);

  if (!name || !students || students <= 0) {
    showSaveError('Enter a valid group name and positive student strength.');
    return;
  }

  const res = await apiMutate(
    `/api/groups`,
    'POST',
    { name, students, branch: activeBranch, semester: activeSemester },
    `Saved class "${name}" to ${activeBranch} (${activeSemester}).`
  );
  if (res) {
    nameInput.value = '';
    countInput.value = '';
    await reloadScopeData(false);
  }
}

function openEditGroupModal(index) {
  const g = groups[index];
  if (!g) return;
  modalContext = { type: 'group', id: g.id };
  document.getElementById('editModalTitle').textContent = `Edit Class Group — ${g.name}`;
  document.getElementById('editModalBody').innerHTML = `
    <div class="form-group">
      <label for="editGroupName">Group / Section Name</label>
      <input type="text" id="editGroupName" value="${escapeHtml(g.name)}" />
    </div>
    <div class="form-group">
      <label for="editGroupStudents">Student Strength</label>
      <input type="number" id="editGroupStudents" min="1" value="${Number(g.students)}" />
    </div>
  `;
  document.getElementById('editModalOverlay').classList.remove('hidden');
}

async function deleteGroup(index) {
  const target = groups[index];
  if (!target) return;
  const res = await apiMutate(
    `/api/groups/${encodeURIComponent(target.id)}`,
    'DELETE',
    null,
    `Deleted class "${target.name}".`
  );
  if (res) await reloadScopeData(false);
}

function displayGroups() {
  const container = document.getElementById('groupList');
  if (!container) return;
  if (groups.length === 0) {
    container.innerHTML = `<div class="empty-state">No classes added yet for ${escapeHtml(activeBranch)} (${escapeHtml(activeSemester)}). Add a class above.</div>`;
    return;
  }
  container.innerHTML = groups.map((g, idx) => `
    <div class="data-item">
      <div>
        <strong>${escapeHtml(g.name)}</strong>
        <span class="item-meta">👥 ${g.students} Students</span>
        <span class="item-meta">${escapeHtml(g.branch || activeBranch)} • ${escapeHtml(g.semester || activeSemester)}</span>
      </div>
      <div class="item-actions">
        <button type="button" class="edit-btn" onclick="openEditGroupModal(${idx})">✏ Edit</button>
        <button type="button" class="delete-btn" onclick="deleteGroup(${idx})">Delete</button>
      </div>
    </div>
  `).join('');
}

// =============================================================
// TEACHERS CRUD + INLINE EDIT
// =============================================================
async function fetchTeachers() {
  try {
    const res = await fetch(`${API_BASE}/api/teachers?${scopeQuery()}`);
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      teachers = json.data;
      displayTeachers();
      populateTeacherSelector();
    }
  } catch (err) {
    console.error('Error fetching teachers:', err);
  }
}

async function addTeacher() {
  const nameInput = document.getElementById('teacherName');
  const subjectInput = document.getElementById('teacherSubject');
  const availInput = document.getElementById('teacherAvailability');

  const name = nameInput.value.trim().toUpperCase();
  const subject = subjectInput.value.trim();
  const availability = availInput.value.trim();

  if (!name || !subject || !availability) {
    showSaveError('Teacher name, subject, and available days are required.');
    return;
  }

  const res = await apiMutate(
    '/api/teachers',
    'POST',
    { name, subject, availability, branch: activeBranch, semester: activeSemester },
    `Saved teacher "${name}" to ${activeBranch} (${activeSemester}).`
  );
  if (res) {
    nameInput.value = '';
    subjectInput.value = '';
    availInput.value = '';
    await reloadScopeData(false);
  }
}

function openEditTeacherModal(index) {
  const t = teachers[index];
  if (!t) return;
  modalContext = { type: 'teacher', id: t.id };
  document.getElementById('editModalTitle').textContent = `Edit Teacher — ${t.name}`;
  document.getElementById('editModalBody').innerHTML = `
    <div class="form-group">
      <label for="editTeacherName">Teacher Name</label>
      <input type="text" id="editTeacherName" value="${escapeHtml(t.name)}" />
    </div>
    <div class="form-group">
      <label for="editTeacherSubject">Primary Subject</label>
      <input type="text" id="editTeacherSubject" value="${escapeHtml(t.subject)}" />
    </div>
    <div class="form-group">
      <label for="editTeacherAvail">Available Days (e.g. Mon,Tue,Wed,Thu)</label>
      <input type="text" id="editTeacherAvail" value="${escapeHtml(t.availability)}" />
    </div>
  `;
  document.getElementById('editModalOverlay').classList.remove('hidden');
}

async function deleteTeacher(index) {
  const target = teachers[index];
  if (!target) return;
  const res = await apiMutate(
    `/api/teachers/${encodeURIComponent(target.id)}`,
    'DELETE',
    null,
    `Deleted teacher "${target.name}".`
  );
  if (res) await reloadScopeData(false);
}

function displayTeachers() {
  const container = document.getElementById('teacherList');
  if (!container) return;
  if (teachers.length === 0) {
    container.innerHTML = `<div class="empty-state">No faculty added yet for ${escapeHtml(activeBranch)} (${escapeHtml(activeSemester)}).</div>`;
    return;
  }
  container.innerHTML = teachers.map((t, idx) => `
    <div class="data-item">
      <div>
        <strong>${escapeHtml(t.name)}</strong>
        <span class="item-meta">📚 ${escapeHtml(t.subject)}</span>
        <span class="item-meta">📅 ${escapeHtml(t.availability)}</span>
      </div>
      <div class="item-actions">
        <button type="button" class="edit-btn" onclick="openEditTeacherModal(${idx})">✏ Edit</button>
        <button type="button" class="delete-btn" onclick="deleteTeacher(${idx})">Delete</button>
      </div>
    </div>
  `).join('');
}

// =============================================================
// SUBJECTS CRUD + INLINE EDIT
// =============================================================
async function fetchSubjects() {
  try {
    const res = await fetch(`${API_BASE}/api/subjects?${scopeQuery()}`);
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      subjects = json.data;
      displaySubjects();
    }
  } catch (err) {
    console.error('Error fetching subjects:', err);
  }
}

async function addSubject() {
  const nameInput = document.getElementById('subjectName');
  const teacherInput = document.getElementById('subjectTeacher');
  const periodsInput = document.getElementById('subjectPeriods');
  const groupInput = document.getElementById('subjectGroup');
  const roomTypeInput = document.getElementById('subjectRoomType');

  const name = nameInput.value.trim();
  const teacher = teacherInput.value.trim().toUpperCase();
  const periodsPerWeek = Number(periodsInput.value);
  const groupName = groupInput.value.trim().toUpperCase();
  const roomType = roomTypeInput.value.trim() || 'Classroom';

  if (!name || !teacher || !periodsPerWeek || !groupName) {
    showSaveError('Enter subject name, teacher, periods/week, and student group.');
    return;
  }

  const res = await apiMutate(
    '/api/subjects',
    'POST',
    { name, teacher, periodsPerWeek, groupName, roomType, branch: activeBranch, semester: activeSemester },
    `Saved subject "${name}" to ${activeBranch} (${activeSemester}).`
  );
  if (res) {
    nameInput.value = '';
    teacherInput.value = '';
    periodsInput.value = '';
    groupInput.value = '';
    roomTypeInput.value = '';
    await reloadScopeData(false);
  }
}

function openEditSubjectModal(index) {
  const s = subjects[index];
  if (!s) return;
  modalContext = { type: 'subject', id: s.id };
  document.getElementById('editModalTitle').textContent = `Edit Subject — ${s.name}`;
  document.getElementById('editModalBody').innerHTML = `
    <div class="form-group">
      <label for="editSubjectName">Subject Name</label>
      <input type="text" id="editSubjectName" value="${escapeHtml(s.name)}" />
    </div>
    <div class="form-group">
      <label for="editSubjectTeacher">Assigned Teacher</label>
      <input type="text" id="editSubjectTeacher" value="${escapeHtml(s.teacher)}" />
    </div>
    <div class="form-grid form-grid-2">
      <div class="form-group">
        <label for="editSubjectPeriods">Periods / Week</label>
        <input type="number" id="editSubjectPeriods" min="1" value="${Number(s.periodsPerWeek || s.periods)}" />
      </div>
      <div class="form-group">
        <label for="editSubjectGroup">Student Group</label>
        <input type="text" id="editSubjectGroup" value="${escapeHtml(s.groupName || s.group)}" />
      </div>
    </div>
    <div class="form-group">
      <label for="editSubjectRoomType">Room Type</label>
      <input type="text" id="editSubjectRoomType" value="${escapeHtml(s.roomType)}" />
    </div>
  `;
  document.getElementById('editModalOverlay').classList.remove('hidden');
}

async function deleteSubject(index) {
  const target = subjects[index];
  if (!target) return;
  const res = await apiMutate(
    `/api/subjects/${encodeURIComponent(target.id)}`,
    'DELETE',
    null,
    `Deleted subject "${target.name}".`
  );
  if (res) await reloadScopeData(false);
}

function displaySubjects() {
  const container = document.getElementById('subjectList');
  if (!container) return;
  if (subjects.length === 0) {
    container.innerHTML = `<div class="empty-state">No subjects configured yet for ${escapeHtml(activeBranch)} (${escapeHtml(activeSemester)}).</div>`;
    return;
  }
  container.innerHTML = subjects.map((s, idx) => `
    <div class="data-item">
      <div>
        <strong>${escapeHtml(s.name)}</strong>
        <span class="item-meta">👨‍🏫 ${escapeHtml(s.teacher)}</span>
        <span class="item-meta">⏱ ${s.periodsPerWeek || s.periods} hrs/wk</span>
        <span class="item-meta">👥 ${escapeHtml(s.groupName || s.group)}</span>
        <span class="item-meta">🏛 ${escapeHtml(s.roomType)}</span>
      </div>
      <div class="item-actions">
        <button type="button" class="edit-btn" onclick="openEditSubjectModal(${idx})">✏ Edit</button>
        <button type="button" class="delete-btn" onclick="deleteSubject(${idx})">Delete</button>
      </div>
    </div>
  `).join('');
}

// =============================================================
// ROOMS CRUD + INLINE EDIT
// =============================================================
async function fetchRooms() {
  try {
    const res = await fetch(`${API_BASE}/api/rooms`);
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      rooms = json.data;
      displayRooms();
    }
  } catch (err) {
    console.error('Error fetching rooms:', err);
  }
}

async function addRoom() {
  const nameInput = document.getElementById('roomName');
  const capInput = document.getElementById('roomCapacity');
  const typeInput = document.getElementById('roomType');

  const name = nameInput.value.trim().toUpperCase();
  const capacity = Number(capInput.value);
  const type = typeInput.value.trim() || 'Classroom';

  if (!name || !capacity || capacity <= 0) {
    showSaveError('Enter room name and positive capacity.');
    return;
  }

  const res = await apiMutate(
    '/api/rooms',
    'POST',
    { name, capacity, type },
    `Saved room "${name}" to shared campus registry.`
  );
  if (res) {
    nameInput.value = '';
    capInput.value = '';
    typeInput.value = '';
    await reloadScopeData(false);
  }
}

function openEditRoomModal(index) {
  const r = rooms[index];
  if (!r) return;
  modalContext = { type: 'room', id: r.id };
  document.getElementById('editModalTitle').textContent = `Edit Room — ${r.name}`;
  document.getElementById('editModalBody').innerHTML = `
    <div class="form-group">
      <label for="editRoomName">Room / Lab Name</label>
      <input type="text" id="editRoomName" value="${escapeHtml(r.name)}" />
    </div>
    <div class="form-grid form-grid-2">
      <div class="form-group">
        <label for="editRoomCapacity">Capacity</label>
        <input type="number" id="editRoomCapacity" min="1" value="${Number(r.capacity)}" />
      </div>
      <div class="form-group">
        <label for="editRoomType">Room Type</label>
        <input type="text" id="editRoomType" value="${escapeHtml(r.type)}" />
      </div>
    </div>
  `;
  document.getElementById('editModalOverlay').classList.remove('hidden');
}

async function deleteRoom(index) {
  const target = rooms[index];
  if (!target) return;
  const res = await apiMutate(
    `/api/rooms/${encodeURIComponent(target.id)}`,
    'DELETE',
    null,
    `Deleted room "${target.name}".`
  );
  if (res) await reloadScopeData(false);
}

function displayRooms() {
  const container = document.getElementById('roomList');
  if (!container) return;
  if (rooms.length === 0) {
    container.innerHTML = `<div class="empty-state">No rooms configured. Add at least one Classroom or Lab above.</div>`;
    return;
  }
  container.innerHTML = rooms.map((r, idx) => `
    <div class="data-item">
      <div>
        <strong>${escapeHtml(r.name)}</strong>
        <span class="item-meta">Capacity: ${r.capacity}</span>
        <span class="item-meta">Type: ${escapeHtml(r.type)}</span>
      </div>
      <div class="item-actions">
        <button type="button" class="edit-btn" onclick="openEditRoomModal(${idx})">✏ Edit</button>
        <button type="button" class="delete-btn" onclick="deleteRoom(${idx})">Delete</button>
      </div>
    </div>
  `).join('');
}

// =============================================================
// MODAL SAVE HANDLER (Groups, Teachers, Subjects, Rooms & Timetable Slots)
// =============================================================
function closeEditModal() {
  document.getElementById('editModalOverlay').classList.add('hidden');
  modalContext = null;
}

async function saveActiveEditModal() {
  if (!modalContext) return;
  let result = null;

  if (modalContext.type === 'group') {
    const name = document.getElementById('editGroupName').value.trim().toUpperCase();
    const students = Number(document.getElementById('editGroupStudents').value);
    if (!name || !students || students <= 0) {
      showSaveError('Valid group name and positive student count required.');
      return;
    }
    result = await apiMutate(`/api/groups/${modalContext.id}`, 'PUT', { name, students }, `Updated class "${name}".`);
  } else if (modalContext.type === 'teacher') {
    const name = document.getElementById('editTeacherName').value.trim().toUpperCase();
    const subject = document.getElementById('editTeacherSubject').value.trim();
    const availability = document.getElementById('editTeacherAvail').value.trim();
    if (!name || !subject || !availability) {
      showSaveError('All teacher fields are required.');
      return;
    }
    result = await apiMutate(`/api/teachers/${modalContext.id}`, 'PUT', { name, subject, availability }, `Updated teacher "${name}".`);
  } else if (modalContext.type === 'subject') {
    const name = document.getElementById('editSubjectName').value.trim();
    const teacher = document.getElementById('editSubjectTeacher').value.trim().toUpperCase();
    const periodsPerWeek = Number(document.getElementById('editSubjectPeriods').value);
    const groupName = document.getElementById('editSubjectGroup').value.trim().toUpperCase();
    const roomType = document.getElementById('editSubjectRoomType').value.trim();
    if (!name || !teacher || !periodsPerWeek || !groupName) {
      showSaveError('All subject fields are required.');
      return;
    }
    result = await apiMutate(
      `/api/subjects/${modalContext.id}`,
      'PUT',
      { name, teacher, periodsPerWeek, groupName, roomType },
      `Updated subject "${name}".`
    );
  } else if (modalContext.type === 'room') {
    const name = document.getElementById('editRoomName').value.trim().toUpperCase();
    const capacity = Number(document.getElementById('editRoomCapacity').value);
    const type = document.getElementById('editRoomType').value.trim();
    if (!name || !capacity || capacity <= 0) {
      showSaveError('Valid room name and capacity required.');
      return;
    }
    result = await apiMutate(`/api/rooms/${modalContext.id}`, 'PUT', { name, capacity, type }, `Updated room "${name}".`);
  } else if (modalContext.type === 'slot') {
    const slotIdx = modalContext.slotIndex;
    const updatedSlots = generatedTimetable.map((item, i) => {
      if (i !== slotIdx) return item;
      const dayIdx = Number(document.getElementById('editSlotDay').value);
      return {
        ...item,
        dayIndex: dayIdx,
        day: DAYS[dayIdx],
        period: Number(document.getElementById('editSlotPeriod').value),
        subject: document.getElementById('editSlotSubject').value.trim(),
        teacher: document.getElementById('editSlotTeacher').value.trim().toUpperCase(),
        room: document.getElementById('editSlotRoom').value.trim().toUpperCase()
      };
    });
    result = await apiMutate(
      `/api/timetable/latest?${scopeQuery()}`,
      'PUT',
      { timetable: updatedSlots },
      'Saved timetable edit and re-checked conflicts.'
    );
    if (result) {
      latestResultData = result;
      generatedTimetable = result.timetable || [];
    }
  }

  if (result) {
    closeEditModal();
    await reloadScopeData(false);
  }
}

// =============================================================
// SETTINGS MANAGEMENT (SCOPED PER BRANCH & SEMESTER)
// =============================================================
async function fetchSettings() {
  try {
    const res = await fetch(`${API_BASE}/api/settings?${scopeQuery()}`);
    const json = await res.json();
    if (json.success && json.data) {
      const wDays = document.getElementById('workingDays');
      const pDay = document.getElementById('periodsPerDay');
      if (wDays) wDays.value = json.data.workingDays || 5;
      if (pDay) pDay.value = json.data.periodsPerDay || 6;
    }
  } catch (err) {
    console.error('Error fetching settings:', err);
  }
}

async function saveSettings() {
  const workingDays = Number(document.getElementById('workingDays').value);
  const periodsPerDay = Number(document.getElementById('periodsPerDay').value);
  const msg = document.getElementById('settingsMessage');

  if (workingDays < 1 || workingDays > 7 || periodsPerDay < 1 || periodsPerDay > 12) {
    showSaveError('Working days must be 1–7 and periods/day 1–12.');
    return;
  }

  const res = await apiMutate(
    '/api/settings',
    'POST',
    { workingDays, periodsPerDay, branch: activeBranch, semester: activeSemester },
    `Saved working hours for ${activeBranch} (${activeSemester}).`
  );
  if (res) {
    if (msg) msg.textContent = `✓ Saved ${workingDays} days/week & ${periodsPerDay} periods/day for ${activeBranch} (${activeSemester}).`;
    await reloadScopeData(false);
  }
}

// =============================================================
// TIMETABLE GENERATION, VALIDATION & EDITING
// =============================================================
function validateInput() {
  if (groups.length === 0) {
    showSaveError(`Add at least one class group in ${activeBranch} (${activeSemester}) before generating.`);
    return false;
  }
  if (teachers.length === 0) {
    showSaveError(`Add at least one teacher in ${activeBranch} (${activeSemester}) before generating.`);
    return false;
  }
  if (subjects.length === 0) {
    showSaveError(`Add at least one subject in ${activeBranch} (${activeSemester}) before generating.`);
    return false;
  }
  if (rooms.length === 0) {
    showSaveError('Add at least one campus room before generating.');
    return false;
  }
  return true;
}

async function fetchLatestTimetable() {
  try {
    const res = await fetch(`${API_BASE}/api/timetable/latest?${scopeQuery()}`);
    if (res.status === 404) {
      latestResultData = null;
      generatedTimetable = [];
      renderValidationReport(null);
      renderOptimizationResults(null);
      displayTimetable();
      return;
    }
    const data = await res.json();
    if (res.ok && data.success && Array.isArray(data.timetable)) {
      latestResultData = data;
      generatedTimetable = data.timetable;
      renderValidationReport(data.validation);
      renderOptimizationResults(data);
      displayTimetable();
    }
  } catch (err) {
    console.warn('Could not load saved timetable:', err.message);
  }
}

async function generateTimetable(navigateToResults = true) {
  if (!validateInput()) return false;

  const btn = document.getElementById('generateBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Optimizing & Saving...';
  }

  const workingDays = Number(document.getElementById('workingDays')?.value || 5);
  const periodsPerDay = Number(document.getElementById('periodsPerDay')?.value || 6);

  try {
    const data = await apiMutate(
      '/api/generate',
      'POST',
      {
        branch: activeBranch,
        semester: activeSemester,
        settings: { workingDays, periodsPerDay }
      },
      `Generated & saved ${activeBranch} (${activeSemester}) timetable.`
    );
    if (!data) return false;

    latestResultData = data;
    generatedTimetable = data.timetable || [];
    await fetchCrossBranchContext();
    renderValidationReport(data.validation);
    renderOptimizationResults(data);
    displayTimetable();
    renderTeacherTimetableSection();
    if (navigateToResults) showSection('results');
    return true;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '⚡ Generate & Save Timetable';
    }
  }
}

function renderValidationReport(validation) {
  const container = document.getElementById('validationReport');
  if (!container) return;

  if (!validation) {
    container.innerHTML = '';
    return;
  }

  const conflicts = validation.conflicts || [];
  const unscheduled = validation.unscheduled || [];

  if (validation.valid) {
    container.innerHTML = `
      <div class="validation-box validation-ok">
        <h3>✓ Conflict &amp; Constraint Verification Passed (0 Conflicts • 100% Placed)</h3>
        <p>Verified zero teacher collisions (including across concurrent branches), zero student group overlaps, zero room double-bookings, and full teacher availability compliance.</p>
      </div>
    `;
    return;
  }

  let issuesHtml = '';
  conflicts.forEach(c => {
    issuesHtml += `<li><strong>[Conflict — ${escapeHtml(c.type)}]</strong> ${escapeHtml(c.message)}</li>`;
  });
  unscheduled.forEach(u => {
    issuesHtml += `<li><strong>[Unscheduled — ${escapeHtml(u.subject)} / ${escapeHtml(u.group)}]</strong> Scheduled ${u.scheduled}/${u.required} periods (${u.missingPeriods} missing). <em>Reason:</em> ${escapeHtml(u.reason)}</li>`;
  });

  container.innerHTML = `
    <div class="validation-box validation-warn">
      <h3>⚠ Schedule Attention Needed (${conflicts.length} Conflict(s), ${validation.unscheduledCount || 0} Unscheduled Period(s))</h3>
      <ul class="validation-issue-list">${issuesHtml}</ul>
    </div>
  `;
}

function renderOptimizationResults(resultData) {
  const summary = document.getElementById('optimizationSummary');
  const scoreBox = document.getElementById('scoreBreakdown');
  const workloadEl = document.getElementById('teacherWorkload');
  const roomEl = document.getElementById('roomUtilization');

  if (!resultData || !resultData.metrics) {
    if (summary) summary.innerHTML = `<div class="result-box"><h3>No Saved Summary Yet</h3><p>Generate a timetable for ${escapeHtml(activeBranch)} (${escapeHtml(activeSemester)}) to see optimization metrics.</p></div>`;
    if (scoreBox) scoreBox.innerHTML = '';
    if (workloadEl) workloadEl.innerHTML = '';
    if (roomEl) roomEl.innerHTML = '';
    return;
  }

  const m = resultData.metrics;
  if (summary) {
    summary.innerHTML = `
      <div class="result-box">
        <h3>${escapeHtml(activeBranch)} • ${escapeHtml(activeSemester)} Status</h3>
        <p><strong>Placed Periods:</strong> ${m.scheduledAssignments} / ${m.requiredAssignments} (${(m.completionPercentage || 0).toFixed(1)}%)</p>
        <p><strong>Persistence:</strong> Saved in Shared SQLite DB ${resultData.editedManually ? '(with Manual Edits)' : ''}</p>
        <p><strong>Last Updated:</strong> ${resultData.savedAt ? new Date(resultData.savedAt).toLocaleString() : 'Just now'}</p>
      </div>
    `;
  }

  if (scoreBox && m.scoreBreakdown) {
    const b = m.scoreBreakdown;
    scoreBox.innerHTML = `
      <div class="result-box">
        <h3>Optimization Quality Score: ${b.totalScore ?? resultData.score}/100</h3>
        <p>Room Match Score: ${b.roomScore ?? 0} / 20</p>
        <p>Faculty Workload Balance: ${b.workloadScore ?? 0} / 25</p>
        <p>Weekly Spread Score: ${b.spreadScore ?? 0} / 30</p>
        <p>Consecutive Gap Score: ${b.consecutiveScore ?? 0} / 25</p>
      </div>
    `;
  }

  if (workloadEl && m.teacherWorkloads) {
    workloadEl.innerHTML = Object.entries(m.teacherWorkloads).map(([name, count]) => `
      <div class="result-box workload-box">
        <strong>👨‍🏫 ${escapeHtml(name)}</strong>
        <span>${count} periods/week</span>
      </div>
    `).join('') || `<div class="result-box">No teacher workload data.</div>`;
  }

  if (roomEl && m.roomUtilization) {
    roomEl.innerHTML = Object.entries(m.roomUtilization).map(([name, count]) => `
      <div class="result-box room-box">
        <strong>🏫 ${escapeHtml(name)}</strong>
        <span>${count} periods used</span>
      </div>
    `).join('') || `<div class="result-box">No room utilization data.</div>`;
  }
}

function openEditSlotModal(slotIndex) {
  const item = generatedTimetable[slotIndex];
  if (!item) return;
  const workingDays = Number(document.getElementById('workingDays')?.value || 5);
  const periodsPerDay = Number(document.getElementById('periodsPerDay')?.value || 6);

  modalContext = { type: 'slot', slotIndex };
  document.getElementById('editModalTitle').textContent = `Edit Timetable Slot — ${item.group}`;
  document.getElementById('editModalBody').innerHTML = `
    <div class="form-grid form-grid-2">
      <div class="form-group">
        <label for="editSlotDay">Day</label>
        <select id="editSlotDay">
          ${DAYS.slice(0, workingDays).map((d, idx) => `<option value="${idx}" ${idx === Number(item.dayIndex) ? 'selected' : ''}>${d}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label for="editSlotPeriod">Period</label>
        <select id="editSlotPeriod">
          ${Array.from({ length: periodsPerDay }, (_, idx) => `<option value="${idx + 1}" ${idx + 1 === Number(item.period) ? 'selected' : ''}>Period ${idx + 1}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="form-group">
      <label for="editSlotSubject">Subject</label>
      <input type="text" id="editSlotSubject" value="${escapeHtml(item.subject)}" />
    </div>
    <div class="form-grid form-grid-2">
      <div class="form-group">
        <label for="editSlotTeacher">Teacher</label>
        <input type="text" id="editSlotTeacher" value="${escapeHtml(item.teacher)}" />
      </div>
      <div class="form-group">
        <label for="editSlotRoom">Room</label>
        <input type="text" id="editSlotRoom" value="${escapeHtml(item.room)}" />
      </div>
    </div>
  `;
  document.getElementById('editModalOverlay').classList.remove('hidden');
}

function displayTimetable() {
  const container = document.getElementById('timetableOutput');
  if (!container) return;

  if (!generatedTimetable || generatedTimetable.length === 0) {
    container.innerHTML = `<div class="empty-state">No saved timetable yet for ${escapeHtml(activeBranch)} (${escapeHtml(activeSemester)}). Click "Generate" to build and share it.</div>`;
    return;
  }

  const workingDays = Number(document.getElementById('workingDays')?.value || 5);
  const periodsPerDay = Number(document.getElementById('periodsPerDay')?.value || 6);
  const days = DAYS.slice(0, workingDays);

  const uniqueGroups = Array.from(new Set(generatedTimetable.map(t => t.group))).sort();

  container.innerHTML = uniqueGroups.map(groupName => {
    const groupSlots = generatedTimetable.filter(t => t.group === groupName);
    let rowsHtml = '';

    for (let period = 1; period <= periodsPerDay; period++) {
      if (period === 3) {
        rowsHtml += `
          <tr class="break-row">
            <td>11:00 - 11:15 AM</td>
            <td colspan="${days.length}"><div class="break-content">☕ <strong>SHORT BREAK</strong></div></td>
          </tr>
        `;
      }
      if (period === 5) {
        rowsHtml += `
          <tr class="break-row">
            <td>1:15 - 2:00 PM</td>
            <td colspan="${days.length}"><div class="break-content">🍱 <strong>LUNCH BREAK</strong></div></td>
          </tr>
        `;
      }

      rowsHtml += `
        <tr>
          <td class="period-info">
            <strong>Period ${period}</strong>
            <span>${PERIOD_TIMES[period - 1] || 'Class Hour'}</span>
          </td>
      `;

      days.forEach((day, dIdx) => {
        const slotIdx = generatedTimetable.findIndex(
          t => t.group === groupName && (t.day === day || Number(t.dayIndex) === dIdx) && Number(t.period) === period
        );
        if (slotIdx !== -1) {
          const slot = generatedTimetable[slotIdx];
          const isLab = String(slot.roomType || slot.room || '').toLowerCase().includes('lab');
          rowsHtml += `
            <td>
              <div class="subject-card ${isLab ? 'lab-card' : ''}" onclick="openEditSlotModal(${slotIdx})" title="Click to edit this slot">
                <strong>${escapeHtml(slot.subject)}</strong>
                <span class="teacher-name">👨‍🏫 ${escapeHtml(slot.teacher)}</span>
                <div class="class-details">
                  <span>🏫 ${escapeHtml(slot.room)}</span>
                  <span class="slot-edit-hint">✏ Edit</span>
                </div>
              </div>
            </td>
          `;
        } else {
          rowsHtml += `
            <td>
              <div class="subject-card free-card">
                <strong>FREE</strong>
                <span>P${period} Open</span>
              </div>
            </td>
          `;
        }
      });
      rowsHtml += '</tr>';
    }

    return `
      <div class="group-timetable">
        <div class="timetable-header group-header">
          <div>
            <h2>${escapeHtml(activeBranch)} • ${escapeHtml(groupName)} (${escapeHtml(activeSemester)})</h2>
            <p>${groupSlots.length} Weekly Sessions • Click any card to edit &amp; sync</p>
          </div>
          <div class="timetable-badges">
            <span>${days.length} Days</span>
            <span>${periodsPerDay} Periods/Day</span>
          </div>
        </div>
        <div class="professional-timetable-wrapper">
          <table class="professional-timetable">
            <thead>
              <tr>
                <th>PERIOD / TIME</th>
                ${days.map(d => `<th>${d}</th>`).join('')}
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  }).join('');
}

// =============================================================
// PERSONAL TEACHER TIMETABLE BUILDER & CROSS-BRANCH MATRIX
// =============================================================
function populateTeacherSelector() {
  const select = document.getElementById('personalTeacherSelect');
  const pills = document.getElementById('teacherSelectorPills');
  const filterMode = document.getElementById('teacherScopeFilter')?.value || 'ALL';
  if (!select) return;

  const pool = getFilteredTeachersForMatrix(filterMode);
  const uniqueNames = Array.from(new Set(pool.map(t => t.name))).sort();

  const previous = selectedPersonalTeacher || select.value;
  select.innerHTML = `<option value="">Choose a teacher...</option>`;

  uniqueNames.forEach(name => {
    const records = pool.filter(t => t.name === name);
    const subjSummary = Array.from(new Set(records.map(r => r.subject))).join(', ');
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = `${name} — ${subjSummary}`;
    select.appendChild(opt);
  });

  if (previous && uniqueNames.includes(previous)) {
    selectedPersonalTeacher = previous;
  } else {
    selectedPersonalTeacher = uniqueNames[0] || '';
  }
  select.value = selectedPersonalTeacher;

  if (pills) {
    pills.innerHTML = '';
    uniqueNames.forEach(name => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `teacher-pill ${name === selectedPersonalTeacher ? 'active' : ''}`;
      btn.textContent = name;
      btn.onclick = () => selectPersonalTeacher(name);
      pills.appendChild(btn);
    });
  }
}

function getFilteredTeachersForMatrix(filterMode) {
  const source = allBranchTeachers.length ? allBranchTeachers : teachers;
  if (filterMode === 'ACTIVE_EXACT') {
    return source.filter(t => t.branch === activeBranch && t.semester === activeSemester);
  }
  if (filterMode === 'ACTIVE_SEM') {
    return source.filter(t => t.semester === activeSemester);
  }
  return source;
}

function getFilteredTimetableSlotsForTeacher(teacherName, filterMode) {
  const targetUpper = String(teacherName || '').trim().toUpperCase();
  const savedPool = allSavedTimetables.length
    ? allSavedTimetables
    : (generatedTimetable.length ? [{ branch: activeBranch, semester: activeSemester, timetable: generatedTimetable }] : []);

  const slots = [];
  savedPool.forEach(tt => {
    if (filterMode === 'ACTIVE_EXACT' && (tt.branch !== activeBranch || tt.semester !== activeSemester)) return;
    if (filterMode === 'ACTIVE_SEM' && tt.semester !== activeSemester) return;
    (tt.timetable || []).forEach(slot => {
      if (String(slot.teacher || '').trim().toUpperCase() === targetUpper) {
        slots.push({ ...slot, branch: tt.branch, semester: tt.semester });
      }
    });
  });
  return slots;
}

function selectPersonalTeacher(name) {
  selectedPersonalTeacher = name;
  const select = document.getElementById('personalTeacherSelect');
  if (select) select.value = name;
  renderTeacherTimetableSection();
}

function onPersonalTeacherChange() {
  const select = document.getElementById('personalTeacherSelect');
  selectedPersonalTeacher = select ? select.value : '';
  renderTeacherTimetableSection();
}

async function generatePersonalTeacherTimetable() {
  const btn = document.getElementById('generatePersonalBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Optimizing...';
  }
  await generateTimetable(false);
  if (btn) {
    btn.disabled = false;
    btn.textContent = '⚡ Refresh & Optimize Active Branch';
  }
}

async function submitCustomTeacherTimetable() {
  const branch = document.getElementById('ptBranch').value;
  const semester = document.getElementById('ptSemester').value;
  const teacherName = document.getElementById('ptTeacherName').value.trim().toUpperCase();
  const availability = document.getElementById('ptAvailability').value.trim() || 'Mon,Tue,Wed,Thu,Fri';
  const subject = document.getElementById('ptSubject').value.trim();
  const group = document.getElementById('ptGroup').value.trim().toUpperCase();
  const students = Number(document.getElementById('ptStudents').value || 55);
  const periodsPerWeek = Number(document.getElementById('ptPeriods').value || 4);
  const roomType = document.getElementById('ptRoomType').value || 'Classroom';

  if (!teacherName || !subject || !group) {
    showSaveError('Enter Teacher Name, Subject Name, and Class/Section.');
    return;
  }

  const btn = document.getElementById('ptSubmitBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Generating & Saving...';
  }

  try {
    const res = await apiMutate(
      '/api/generate-teacher',
      'POST',
      {
        branch,
        semester,
        teacherName,
        availability,
        courses: [{ subject, group, students, periodsPerWeek, roomType }]
      },
      `Generated & saved ${teacherName}'s schedule in ${branch} (${semester})!`
    );

    if (res) {
      activeBranch = branch;
      activeSemester = semester;
      selectedPersonalTeacher = teacherName;
      updateScopeUI();
      await reloadScopeData(false);
      renderTeacherTimetableSection();
      if (res.validation && !res.validation.valid) {
        renderValidationReport(res.validation);
        showToast('Generated with constraint notes — check Results & Validation panel for details.', 'info');
      }
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '📅 Generate & Save Teacher Timetable';
    }
  }
}

function renderTeacherTimetableSection() {
  populateTeacherSelector();
  displayPersonalTeacherGrid();
  displayAllFacultyMatrix();
}

function isTeacherAvailableOnDay(records, dayName) {
  if (!records || records.length === 0) return true;
  const shortDay = dayName.substring(0, 3).toLowerCase();
  return records.some(r => {
    const avail = String(r.availability || '').toLowerCase();
    return !avail || avail.includes('all') || avail.includes(shortDay) || avail.includes(dayName.toLowerCase());
  });
}

function displayPersonalTeacherGrid() {
  const container = document.getElementById('personalTeacherOutput');
  if (!container) return;

  const filterMode = document.getElementById('teacherScopeFilter')?.value || 'ALL';
  const teacherRecords = getFilteredTeachersForMatrix(filterMode).filter(t => t.name === selectedPersonalTeacher);

  if (!selectedPersonalTeacher || teacherRecords.length === 0) {
    container.innerHTML = `<div class="empty-state">Select a teacher above or use the form to generate an individual teacher timetable.</div>`;
    return;
  }

  const myEntries = getFilteredTimetableSlotsForTeacher(selectedPersonalTeacher, filterMode);
  const workingDays = Number(document.getElementById('workingDays')?.value || 5);
  const periodsPerDay = Number(document.getElementById('periodsPerDay')?.value || 6);
  const days = DAYS.slice(0, workingDays);

  if (myEntries.length === 0) {
    container.innerHTML = `
      <div class="result-box">
        <h3>${escapeHtml(selectedPersonalTeacher)} — Schedule Not Generated Yet</h3>
        <p>Click <strong>⚡ Refresh &amp; Optimize Active Branch</strong> above or generate a schedule for the branches this teacher handles.</p>
      </div>
    `;
    return;
  }

  const subjectsLabel = Array.from(new Set(teacherRecords.map(r => r.subject))).join(', ');
  const availLabel = Array.from(new Set(teacherRecords.map(r => r.availability))).join(' | ');
  const uniqueSections = Array.from(new Set(myEntries.map(e => `${e.branch} ${e.group}`)));
  const semestersCovered = Array.from(new Set(myEntries.map(e => e.semester)));
  const totalFree = Math.max(0, workingDays * periodsPerDay - myEntries.length);

  let rowsHtml = '';
  for (let period = 1; period <= periodsPerDay; period++) {
    if (period === 3) {
      rowsHtml += `<tr class="break-row"><td>11:00 - 11:15 AM</td><td colspan="${days.length}">☕ SHORT BREAK</td></tr>`;
    }
    if (period === 5) {
      rowsHtml += `<tr class="break-row"><td>1:15 - 2:00 PM</td><td colspan="${days.length}">🍱 LUNCH BREAK</td></tr>`;
    }

    rowsHtml += `
      <tr>
        <td class="period-info">
          <strong>Period ${period}</strong>
          <span>${PERIOD_TIMES[period - 1] || 'Class Hour'}</span>
        </td>
    `;

    days.forEach(day => {
      const slot = myEntries.find(e => e.day === day && Number(e.period) === period);
      if (slot) {
        const isLab = String(slot.roomType || slot.room || '').toLowerCase().includes('lab');
        rowsHtml += `
          <td>
            <div class="subject-card ${isLab ? 'lab-card' : ''}">
              <strong>${escapeHtml(slot.subject)}</strong>
              <span class="teacher-name">${escapeHtml(slot.branch)} • ${escapeHtml(slot.group)} (${escapeHtml(slot.semester)})</span>
              <div class="class-details"><span>🏫 ${escapeHtml(slot.room)}</span></div>
            </div>
          </td>
        `;
      } else if (!isTeacherAvailableOnDay(teacherRecords, day)) {
        rowsHtml += `<td><div class="subject-card unavailable-card"><strong>OFF DAY</strong><span>Unavailable</span></div></td>`;
      } else {
        rowsHtml += `<td><div class="subject-card free-card"><strong>FREE</strong><span>P${period} Open</span></div></td>`;
      }
    });
    rowsHtml += '</tr>';
  }

  container.innerHTML = `
    <div class="teacher-personal-stats">
      <div class="teacher-stat-box"><span>Faculty</span><strong>${escapeHtml(selectedPersonalTeacher)}</strong></div>
      <div class="teacher-stat-box"><span>Subjects</span><strong>${escapeHtml(subjectsLabel)}</strong></div>
      <div class="teacher-stat-box"><span>Weekly Hours</span><strong>${myEntries.length} hrs / ${totalFree} free</strong></div>
      <div class="teacher-stat-box"><span>Semesters &amp; Availability</span><strong>${escapeHtml(semestersCovered.join(', '))} • ${escapeHtml(availLabel)}</strong></div>
    </div>

    <div class="group-timetable">
      <div class="timetable-header group-header">
        <div>
          <h2>${escapeHtml(selectedPersonalTeacher)} — Personal Weekly Timetable</h2>
          <p>Sections: ${escapeHtml(uniqueSections.join(', '))}</p>
        </div>
        <div class="timetable-badges">
          <span>${myEntries.length} Teaching Hours</span>
          <span>${uniqueSections.length} Section(s)</span>
        </div>
      </div>
      <div class="professional-timetable-wrapper">
        <table class="professional-timetable">
          <thead>
            <tr>
              <th>PERIOD / TIME</th>
              ${days.map(d => `<th>${d}</th>`).join('')}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

function displayAllFacultyMatrix() {
  const container = document.getElementById('facultyMatrixOutput');
  if (!container) return;

  const filterMode = document.getElementById('teacherScopeFilter')?.value || 'ALL';
  const pool = getFilteredTeachersForMatrix(filterMode);
  const uniqueNames = Array.from(new Set(pool.map(t => t.name))).sort();

  if (uniqueNames.length === 0) {
    container.innerHTML = `<div class="empty-state">No teachers configured in selected filter scope.</div>`;
    return;
  }

  const workingDays = Number(document.getElementById('workingDays')?.value || 5);
  const periodsPerDay = Number(document.getElementById('periodsPerDay')?.value || 6);
  const days = DAYS.slice(0, workingDays);

  const rowsHtml = uniqueNames.map(name => {
    const records = pool.filter(t => t.name === name);
    const subjLabel = Array.from(new Set(records.map(r => r.subject))).join(', ');
    const myEntries = getFilteredTimetableSlotsForTeacher(name, filterMode);
    const sectionPairs = Array.from(new Set(myEntries.map(e => `${e.branch} ${e.group} — ${e.subject}`)));
    const semesters = Array.from(new Set(myEntries.map(e => `${e.branch} ${e.semester}`)));
    const fallbackSemesters = Array.from(new Set(records.map(r => `${r.branch} ${r.semester}`)));

    const dayCells = days.map(day => {
      const busy = new Set(myEntries.filter(e => e.day === day).map(e => Number(e.period)));
      const free = [];
      for (let p = 1; p <= periodsPerDay; p++) {
        if (!busy.has(p)) free.push(`P${p}`);
      }
      const note = busy.size === 0 ? 'Free all day' : (free.length ? `Free: ${free.join(', ')}` : 'Fully booked');
      return `
        <td>
          <span class="hours-pill">${busy.size} h</span>
          <div class="free-periods-note">${note}</div>
        </td>
      `;
    }).join('');

    return `
      <tr class="faculty-matrix-row ${name === selectedPersonalTeacher ? 'selected-row' : ''}" onclick="selectPersonalTeacher('${escapeHtml(name)}')">
        <td>
          <div class="matrix-teacher-name">${escapeHtml(name)}</div>
          <div class="matrix-teacher-sub">${escapeHtml(subjLabel)}</div>
        </td>
        <td>
          <div class="matrix-sections-count">${sectionPairs.length}</div>
          <div class="matrix-section-list">${sectionPairs.map(escapeHtml).join('<br>') || 'Generate branch timetables to populate'}</div>
        </td>
        <td>${(semesters.length ? semesters : fallbackSemesters).map(escapeHtml).join('<br>')}</td>
        ${dayCells}
        <td class="total-hours-cell">${myEntries.length} h</td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="faculty-matrix-wrapper">
      <table class="faculty-matrix-table">
        <thead>
          <tr>
            <th>Teacher</th>
            <th>Sections Taken</th>
            <th>Branch &amp; Semesters</th>
            ${days.map(d => `<th>${d}<small>hours worked / free periods</small></th>`).join('')}
            <th>Total Hours / Week</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

// =============================================================
// EXPORT CSV & PRINT
// =============================================================
function exportToCSV() {
  if (!generatedTimetable || generatedTimetable.length === 0) {
    showSaveError('Generate a timetable first before exporting CSV.');
    return;
  }
  let csv = 'Branch,Semester,Group,Day,Period,Time,Subject,Teacher,Room,RoomType\n';
  generatedTimetable.forEach(item => {
    csv += `"${activeBranch}","${activeSemester}","${item.group}","${item.day}",${item.period},"${PERIOD_TIMES[Number(item.period) - 1] || ''}","${item.subject}","${item.teacher}","${item.room}","${item.roomType || 'Classroom'}"\n`;
  });
  downloadTextFile(csv, `${activeBranch}_${activeSemester.replace(/\s+/g, '_')}_timetable.csv`, 'text/csv');
  showToast('Exported timetable CSV.', 'success');
}

function exportPersonalTeacherCSV() {
  const filterMode = document.getElementById('teacherScopeFilter')?.value || 'ALL';
  const myEntries = getFilteredTimetableSlotsForTeacher(selectedPersonalTeacher, filterMode);
  if (!selectedPersonalTeacher || myEntries.length === 0) {
    showSaveError('Select a teacher with scheduled classes before exporting.');
    return;
  }
  let csv = 'Teacher,Branch,Semester,Day,Period,Time,Subject,Group,Room\n';
  myEntries.forEach(item => {
    csv += `"${selectedPersonalTeacher}","${item.branch}","${item.semester}","${item.day}",${item.period},"${PERIOD_TIMES[Number(item.period) - 1] || ''}","${item.subject}","${item.group}","${item.room}"\n`;
  });
  downloadTextFile(csv, `${selectedPersonalTeacher}_personal_timetable.csv`, 'text/csv');
  showToast(`Exported ${selectedPersonalTeacher}'s CSV.`, 'success');
}

function downloadTextFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function printTimetable() {
  const content = document.getElementById('timetableOutput');
  if (!content || generatedTimetable.length === 0) {
    showSaveError('Generate a timetable before printing.');
    return;
  }
  window.print();
}

// =============================================================
// DEMO & RESET WORKSPACE MODES
// =============================================================
async function runDemoSampleFlow() {
  const btn = document.getElementById('demoSampleBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Loading Sample & Generating...';
  }
  try {
    const resetRes = await apiMutate('/api/reset', 'POST', { mode: 'sample' }, 'Loaded multi-branch sample dataset.');
    if (!resetRes) return;
    await reloadScopeData(false);
    await generateTimetable(true);
    showToast('Demo sample ready! Try switching Branch/Semester or clicking any slot to edit.', 'success');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '✨ Load Sample Data & Generate';
    }
  }
}

async function switchToCustomMode() {
  if (!confirm(`Clear sample entries in ${activeBranch} (${activeSemester}) so you can enter your own custom classes, teachers, and subjects? Other branches remain untouched.`)) {
    return;
  }
  const res = await apiMutate(
    '/api/reset',
    'POST',
    { mode: 'custom', branch: activeBranch, semester: activeSemester },
    `Switched ${activeBranch} (${activeSemester}) to clean custom workspace.`
  );
  if (res) {
    await reloadScopeData(false);
    showSection('groups');
  }
}

async function resetSampleData() {
  if (!confirm('Restore full multi-branch & Odd/Even semester sample dataset across the shared database?')) {
    return;
  }
  const res = await apiMutate('/api/reset', 'POST', { mode: 'sample' }, 'Sample dataset restored.');
  if (res) {
    await reloadScopeData(false);
  }
}

// =============================================================
// ACADEMIC CALENDAR & HOLIDAYS
// =============================================================
async function fetchHolidays() {
  try {
    const res = await fetch(`${API_BASE}/api/calendar/holidays`);
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      academicHolidays = {};
      json.data.forEach(h => {
        academicHolidays[h.date] = { id: h.id, name: h.name, type: h.type };
      });
      displayHolidayList();
      generateAcademicCalendar();
    }
  } catch (err) {
    console.error('Error fetching holidays:', err);
  }
}

async function addHoliday() {
  const dateInput = document.getElementById('holidayDate');
  const nameInput = document.getElementById('holidayName');
  const date = dateInput?.value;
  const name = nameInput?.value.trim();

  if (!date || !name) {
    showSaveError('Select a date and holiday name.');
    return;
  }
  const res = await apiMutate('/api/calendar/holidays', 'POST', { date, name, type: 'Holiday' }, `Saved holiday "${name}".`);
  if (res) {
    dateInput.value = '';
    nameInput.value = '';
    await reloadScopeData(false);
  }
}

async function deleteHoliday(id) {
  const res = await apiMutate(`/api/calendar/holidays/${encodeURIComponent(id)}`, 'DELETE', null, 'Holiday removed.');
  if (res) await reloadScopeData(false);
}

function displayHolidayList() {
  const container = document.getElementById('holidayList');
  if (!container) return;
  const dates = Object.keys(academicHolidays).sort();
  if (dates.length === 0) {
    container.innerHTML = `<div class="empty-state">No holidays recorded.</div>`;
    return;
  }
  container.innerHTML = dates.map(d => {
    const item = academicHolidays[d];
    return `
      <div class="data-item">
        <div><strong>${d}</strong><span class="item-meta">${escapeHtml(item.name)}</span></div>
        <button type="button" class="delete-btn" onclick="deleteHoliday('${item.id}')">Delete</button>
      </div>
    `;
  }).join('');
}

function formatCalendarDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function changeMonth(delta) {
  calendarCurrentDate.setMonth(calendarCurrentDate.getMonth() + delta);
  selectedCalendarDate = null;
  generateAcademicCalendar();
  showDefaultCalendarMessage();
}

function generateAcademicCalendar() {
  const grid = document.getElementById('calendarGrid');
  const title = document.getElementById('currentMonthYear');
  if (!grid || !title) return;

  const year = calendarCurrentDate.getFullYear();
  const month = calendarCurrentDate.getMonth();
  title.textContent = `${CALENDAR_MONTHS[month]} ${year}`;
  grid.innerHTML = '';

  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach(d => {
    const hdr = document.createElement('div');
    hdr.className = 'cal-day-header';
    hdr.textContent = d;
    grid.appendChild(hdr);
  });

  const firstDay = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();
  for (let i = 0; i < firstDay; i++) {
    grid.appendChild(document.createElement('div'));
  }

  for (let day = 1; day <= totalDays; day++) {
    const date = new Date(year, month, day);
    const dateStr = formatCalendarDate(date);
    const holiday = academicHolidays[dateStr];
    const workingDays = Number(document.getElementById('workingDays')?.value || 5);
    const isOff = !!holiday || date.getDay() === 0 || date.getDay() > workingDays;

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = `cal-day ${isOff ? 'holiday-day' : ''} ${selectedCalendarDate === dateStr ? 'selected-day' : ''}`;
    cell.innerHTML = `<span>${day}</span><span class="cal-day-badge">${holiday ? 'Holiday' : isOff ? 'Off' : 'Class'}</span>`;
    cell.onclick = () => {
      selectedCalendarDate = dateStr;
      generateAcademicCalendar();
      displayDateWiseTimetable(date);
    };
    grid.appendChild(cell);
  }
}

function showDefaultCalendarMessage() {
  const panel = document.getElementById('dateWiseSchedule');
  if (panel) {
    panel.innerHTML = `<div class="empty-state">Select a calendar date to inspect ${escapeHtml(activeBranch)} (${escapeHtml(activeSemester)}) classes.</div>`;
  }
}

function displayDateWiseTimetable(date) {
  const panel = document.getElementById('dateWiseSchedule');
  if (!panel) return;
  const dateStr = formatCalendarDate(date);
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayName = dayNames[date.getDay()];
  const holiday = academicHolidays[dateStr];

  if (holiday) {
    panel.innerHTML = `<h3>${dateStr} (${dayName})</h3><p><strong>Holiday:</strong> ${escapeHtml(holiday.name)}</p>`;
    return;
  }

  const workingDays = Number(document.getElementById('workingDays')?.value || 5);
  if (date.getDay() === 0 || date.getDay() > workingDays) {
    panel.innerHTML = `<h3>${dateStr} (${dayName})</h3><p>Weekly Off — no classes scheduled.</p>`;
    return;
  }

  const dayItems = generatedTimetable.filter(i => i.day === dayName).sort((a, b) => a.period - b.period);
  if (dayItems.length === 0) {
    panel.innerHTML = `<h3>${dateStr} (${dayName})</h3><p>No generated classes found for ${dayName} in ${escapeHtml(activeBranch)} (${escapeHtml(activeSemester)}).</p>`;
    return;
  }

  panel.innerHTML = `
    <h3>${dateStr} (${dayName}) — ${escapeHtml(activeBranch)} (${escapeHtml(activeSemester)})</h3>
    <div class="data-list">
      ${dayItems.map(item => `
        <div class="data-item">
          <div>
            <strong>P${item.period}: ${escapeHtml(item.subject)}</strong>
            <span class="item-meta">👥 ${escapeHtml(item.group)}</span>
            <span class="item-meta">👨‍🏫 ${escapeHtml(item.teacher)}</span>
            <span class="item-meta">🏫 ${escapeHtml(item.room)}</span>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

// =============================================================
// BOOTSTRAP
// =============================================================
document.addEventListener('DOMContentLoaded', () => {
  const addEnter = (ids, fn) => {
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('keypress', e => { if (e.key === 'Enter') fn(); });
    });
  };
  addEnter(['groupName', 'groupCount'], addGroup);
  addEnter(['teacherName', 'teacherSubject', 'teacherAvailability'], addTeacher);
  addEnter(['subjectName', 'subjectTeacher', 'subjectPeriods', 'subjectGroup', 'subjectRoomType'], addSubject);
  addEnter(['roomName', 'roomCapacity', 'roomType'], addRoom);

  const ptB = document.getElementById('ptBranch');
  const ptS = document.getElementById('ptSemester');
  if (ptB) ptB.addEventListener('change', () => { ptB.dataset.userEdited = '1'; });
  if (ptS) ptS.addEventListener('change', () => { ptS.dataset.userEdited = '1'; });

  initAppData();
});
