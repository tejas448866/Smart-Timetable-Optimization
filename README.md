# Smart Timetable Optimizer 🚀
> An intelligent, full-stack academic timetable optimization system that generates conflict-free schedules using constraint satisfaction, simulated annealing, and heuristic scoring.

---

## 🌐 Public Live Deployment

- **Public Web Application:** [https://wines-breeding-sierra-budapest.trycloudflare.com](https://wines-breeding-sierra-budapest.trycloudflare.com)
- **Backend API Base URL:** [https://wines-breeding-sierra-budapest.trycloudflare.com/api](https://wines-breeding-sierra-budapest.trycloudflare.com/api)
- **API Health Check:** [https://wines-breeding-sierra-budapest.trycloudflare.com/api/health](https://wines-breeding-sierra-budapest.trycloudflare.com/api/health)
- **Database Status:** Connected & Live (Pre-seeded with Student Groups, Faculty, Subjects, Rooms, and Academic Calendar)

---

## 📋 Features

- **Shared Persistent Collaboration & Live Sync:** Anyone opening the link can add, edit, or delete classes, teachers, subjects, rooms, working hours, and timetable slots. Changes save immediately to SQLite (`node:sqlite` with WAL mode) and push in real time via Server-Sent Events (`GET /api/events`) plus `GET /api/sync` polling fallback so all open browsers see updates live.
- **Multi-Branch & Both Semesters:** Separate selectable workspaces per Branch (`ISE`, `CSE`, `ECE`, `AIML`) and Semester (`Odd Semester`, `Even Semester`), while preventing concurrent-semester teacher & campus-room double-booking across branches.
- **Personal Teacher Timetable Builder & Cross-Branch Matrix:** Generate a custom schedule for any individual teacher by entering branch, semester, availability, subjects, sections, and constraints, or inspect the All-Faculty Weekly Hours & Free-Period Matrix.
- **Conflict & Unscheduled Reason Diagnostics:** Validates teacher collisions, student group overlaps, room double-bookings, and teacher unavailability, clearly explaining why any unscheduled class could not be placed.
- **Interactive Demo & Strict Dual-Color UI:** Step-by-step Demo guide with 1-click switching between rich sample data and a clean custom workspace, styled in strict Deep Royal Blue & Warm Cream.
- **Export & Print:** Export class or personal teacher timetables to CSV or print cleanly.

---

## 🛠️ Technologies Used

| Tier | Technologies |
|---|---|
| **Frontend** | HTML5, CSS3 (Modern Flexbox/Grid), JavaScript (Vanilla ES6+), Responsive UI |
| **Backend** | Node.js (v24), Express.js, RESTful API, CORS, Dotenv |
| **Optimization Engine** | C++ (Heuristic Search & Simulated Annealing) + Pure JS Native Bridge Fallback |
| **Database** | Embedded SQLite (`node:sqlite` zero-setup) with full schema DDL & MySQL compatibility |
| **Legacy / Secondary Backend** | Java (JDK 26 HttpServer, JDBC DAO pattern, MySQL Connector/J) |
| **Hosting & Public Edge** | Cloudflare Edge Network / Cloudflare Tunnel |

---

## 📁 Project Structure

```text
Smart-Timetable-Optimization-main/
├── backend/
│   ├── src/
│   │   ├── server.js               # Express API server with CORS, health, REST routes, static files
│   │   ├── db.js                   # Database layer (SQLite node:sqlite + MySQL compatibility)
│   │   ├── optimizer.js            # Simulated annealing / heuristic optimization engine
│   │   └── nativeBridge.js         # Invokes main.exe with automatic fallback to JS optimizer
│   ├── test/
│   │   └── api.test.js             # Automated 12-test suite for all REST API endpoints
│   ├── main.cpp                    # Original C++ optimization solver source
│   ├── main.exe                    # Compiled Windows 64-bit solver
│   ├── libstdc++-6.dll             # GCC MinGW runtime DLL (bundled for zero-dependency execution)
│   ├── libgcc_s_seh-1.dll          # GCC MinGW runtime DLL (bundled)
│   ├── libwinpthread-1.dll         # GCC MinGW runtime DLL (bundled)
│   ├── input.txt                   # Engine input data
│   └── output.txt                  # Engine generated schedule
├── frontend/
│   ├── index.html                  # Responsive single-page application UI
│   ├── script.js                   # Frontend controller (fetches APIs, handles forms, renders tables & calendar)
│   └── style.css                   # Professional modern stylesheet
├── database/
│   ├── schema.sql                  # Database DDL (Groups, Teachers, Subjects, Rooms, Calendar, Settings)
│   ├── seed.sql                    # Initial seed records for testing
│   ├── timetable.db                # SQLite persistent database file
│   ├── AcademicCalendarDAO.java    # Java DAO for Academic Calendar
│   ├── DBConnection.java           # Java JDBC Connection manager
│   ├── GroupDAO.java               # Java DAO for Student Groups
│   ├── InputFileGenerator.java     # Java input.txt generator from MySQL
│   ├── RoomDAO.java                # Java DAO for Rooms
│   ├── SubjectDAO.java             # Java DAO for Subjects
│   ├── TeacherDAO.java             # Java DAO for Teachers
│   ├── TestCalendar.java           # Java Calendar tester
│   ├── TestConnection.java         # Java Database tester
│   ├── TimetableServer.java        # Java HTTP Server
│   └── lib/
│       └── mysql-connector-j-26.7.0.jar
├── .env                            # Active environment variables
├── .env.example                    # Environment configuration template
├── Dockerfile                      # Containerization recipe for Docker/Cloud
├── render.yaml                     # Render.com deployment manifest
├── vercel.json                     # Vercel deployment manifest
├── package.json                    # Node.js project scripts and dependencies
└── README.md                       # Project documentation
```

---

## 🔄 How Frontend and Backend are Connected

1. **Automatic Discovery & Relative Paths:**
   The frontend dynamically resolves `window.API_BASE_URL` or defaults to the same host (`/api`). This ensures it works seamlessly both on `http://localhost:5000` and across any deployed domain (such as Cloudflare, Render, or Vercel).
2. **REST & Real-Time Endpoints:**
   - `GET /api/health`: Health status, sync version, and database counts per scope.
   - `GET /api/events` & `GET /api/sync`: Live SSE updates and version polling for multi-user collaboration.
   - `GET /api/groups`, `POST /api/groups`, `PUT /api/groups/:id`, `DELETE /api/groups/:id`: Student group management per branch & semester.
   - `GET /api/teachers`, `POST /api/teachers`, `PUT /api/teachers/:id`, `DELETE /api/teachers/:id`: Faculty details and availability per branch & semester.
   - `GET /api/subjects`, `POST /api/subjects`, `PUT /api/subjects/:id`, `DELETE /api/subjects/:id`: Subject assignments per branch & semester.
   - `GET /api/rooms`, `POST /api/rooms`, `PUT /api/rooms/:id`, `DELETE /api/rooms/:id`: Shared campus classrooms and laboratories.
   - `GET /api/calendar/holidays`, `POST /api/calendar/holidays`, `DELETE /api/calendar/holidays/:id`: Shared academic holiday scheduling.
   - `GET /api/settings`, `POST /api/settings`, `PUT /api/settings`: Scoped working days and periods per day.
   - `POST /api/generate`, `POST /api/generate-teacher`: Runs conflict-checked timetable optimization and persists results to SQLite.
   - `GET /api/timetable/latest`, `PUT /api/timetable/latest`: Reads or collaboratively edits saved timetables.
   - `GET /api/timetable/teacher/:name`: Returns personal teacher schedules across branches and semesters.
   - `POST /api/reset`: Switches between full `sample` data and a clean `custom` workspace for the selected branch & semester.
3. **Optimized Timetable Flow:**
   When the user clicks **Run Optimization Engine**:
   - The frontend triggers `POST /api/generate`.
   - The backend reads current records from the database or accepts customized overrides from the request body.
   - `nativeBridge.js` executes `main.exe` (or `optimizer.js` fallback) to generate conflict-free schedules.
   - The response delivers the full schedule, workload balances, room utilization rates, and optimization scores back to the UI.
   - The frontend dynamically renders the timetable tables and updates the date-wise academic calendar view.

---

## 🚀 Running the Project Locally

### Prerequisites
- Node.js (version 20 or higher recommended)
- Git

### Quick Start (Node.js Full-Stack)
1. Clone or extract the project folder:
   ```bash
   cd Smart-Timetable-Optimization-main
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run automated tests to verify your setup:
   ```bash
   npm test
   ```
4. Start the application:
   ```bash
   npm start
   ```
5. Open your browser and visit:
   ```text
   http://localhost:5000
   ```

### Running with Java Backend (Alternative)
If you prefer running the Java backend against MySQL:
1. Ensure MySQL is running on `localhost:3306` with database `SmartTimetableDB`.
2. Import `database/schema.sql` and `database/seed.sql`.
3. Compile and run the Java server:
   ```bash
   cd database
   javac -cp ".;lib/mysql-connector-j-26.7.0.jar" *.java
   java -cp ".;lib/mysql-connector-j-26.7.0.jar" TimetableServer
   ```
4. Open `frontend/index.html` in your browser.

---

## ⚙️ Environment Variables

Create or edit `.env` in the root directory:

```env
PORT=5000
NODE_ENV=production
NATIVE_ENGINE=true
ALLOWED_ORIGINS=*
# Optional: point SQLite to a persistent mounted volume (recommended on Render/Docker)
# DATABASE_PATH=/var/data/timetable.db
```

### Persistence Note for Cloud Hosting
SQLite writes to `database/timetable.db` by default (or `/tmp/timetable.db` when `VERCEL` is set). For permanent shared persistence across container restarts/redeploys on Render or Railway, attach a persistent disk and set `DATABASE_PATH=/var/data/timetable.db`.

---

## 📦 Cloud Deployment Guide

### Deploying to Render / Railway / Docker
1. Push this repository to GitHub (`git push origin main`).
2. In Render or Railway, choose **New Web Service** and link your repo.
3. Attach a persistent disk mounted at `/var/data` and set `DATABASE_PATH=/var/data/timetable.db` so collaborative edits persist across restarts and deploys.

### Deploying to Vercel
1. Run `npx vercel` or connect your GitHub repository in the Vercel Dashboard.
2. Vercel automatically reads `vercel.json` and configures the API serverless functions and static frontend.
