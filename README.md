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

- **Conflict-Free Timetable Generation:** Prevents student group collisions, teacher collisions, and classroom/laboratory double-booking.
- **Academic Calendar Integration:** Interactive monthly calendar view with working days, public holidays, and date-wise timetable lookup.
- **Faculty Availability & Workload Balancing:** Optimizes teacher availability and balances teaching periods across working days.
- **Room Capacity & Type Matching:** Automatically assigns classrooms or laboratories based on capacity and subject room types.
- **Optimization Scoring Engine:** Evaluates room suitability (20 pts), teacher workload (25 pts), subject spread (30 pts), and consecutive period distribution (25 pts) for a total score out of 100.
- **Export & Print:** Export timetable to CSV (`smart_timetable.csv`) or print cleanly formatted schedules for physical posting.
- **Full-Stack REST Architecture:** Frontend seamlessly talks to an Express backend with an embedded SQLite database (zero-setup) and supports MySQL / PostgreSQL via environment variables.
- **Dual Engine Architecture:** Runs native C++ binary (`main.exe` / `main`) with an identical high-performance JavaScript engine fallback.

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
2. **REST Endpoints:**
   - `GET /api/health`: Health status and database connectivity check.
   - `GET /api/groups`, `POST /api/groups`, `DELETE /api/groups/:id`: Student group management.
   - `GET /api/teachers`, `POST /api/teachers`, `DELETE /api/teachers/:id`: Faculty details and availability.
   - `GET /api/subjects`, `POST /api/subjects`, `DELETE /api/subjects/:id`: Academic course configurations.
   - `GET /api/rooms`, `POST /api/rooms`, `DELETE /api/rooms/:id`: Classrooms and laboratory inventory.
   - `GET /api/calendar/holidays`, `POST /api/calendar/holidays`, `DELETE /api/calendar/holidays/:id`: Academic holiday scheduling.
   - `GET /api/settings`, `POST /api/settings`: Working days and periods per day configurations.
   - `POST /api/generate`: Runs the optimization engine, returning conflict-free assignments and evaluation scores.
   - `POST /api/reset`: Resets database to sample default records.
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

# Optional MySQL Configuration (leave commented to use embedded SQLite)
# DB_TYPE=mysql
# DB_HOST=localhost
# DB_PORT=3306
# DB_USER=root
# DB_PASSWORD=your_password
# DB_NAME=SmartTimetableDB
```

---

## 📦 Cloud Deployment Guide

### Deploying to Render / Railway / Docker
1. Push this repository to GitHub.
2. In Render or Railway, choose **New Web Service** and link your repo.
3. The included `Dockerfile` or `render.yaml` automatically installs dependencies, builds the C++ solver, and launches the server.

### Deploying to Vercel
1. Run `npx vercel` or connect your GitHub repository in the Vercel Dashboard.
2. Vercel automatically reads `vercel.json` and configures the API serverless functions and static frontend.
