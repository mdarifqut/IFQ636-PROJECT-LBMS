# Library Book Management System (LBMS)

A web-based Library Book Management System developed for **QUT IFQ636 – Software Life Cycle Development**.

The application uses React, Node.js, Express and MongoDB Atlas. It supports two user roles: **Reader** and **Librarian**.

## 1. Implemented Features

### User Management
- User registration and login using JWT authentication.
- Password hashing using bcrypt.
- Reader and Librarian roles with role-based access.
- Reader role assigned automatically during registration.
- Librarian role assigned manually through MongoDB Atlas.
- User profile and logout functionality.

### Catalogue Management
- Librarians can add, view, update and delete books.
- Search books by title or author.
- View book details and availability.
- Prevent deletion or modification of books with active borrowing records where applicable.

### Book Borrowing Management
- Readers can browse available books and submit borrowing requests.
- Readers can view their borrowing requests and borrowed books.
- Librarians can view all borrowing transactions.
- Librarians can approve or reject borrowing requests.
- Approved borrowing requests update the book status to Borrowed.
- Librarians can record book returns.
- Returned books become Available again.

## 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React |
| Backend | Node.js, Express |
| Database | MongoDB Atlas, Mongoose |
| Authentication | JWT, bcrypt |
| Version Control | Git, GitHub |
| Project Management | Jira |
| CI | GitHub Actions |
| Deployment | AWS EC2, PM2, Nginx |

## 3. System Architecture

The application follows a three-tier architecture:

**React Frontend → Express REST API → MongoDB Atlas**

- **Frontend:** Provides user interfaces for Readers and Librarians.
- **Backend:** Implements authentication, business logic and REST APIs.
- **Database:** Stores users, books and borrowing transactions.
- **Deployment:** AWS EC2 hosts the frontend and backend. Nginx serves the frontend and proxies API requests to the Node.js application managed by PM2.

## 4. Local Setup

### Prerequisites

- Node.js and npm
- MongoDB Atlas database
- Git

### Clone Repository

```bash
git clone https://github.com/mdarifqut/IFQ636-PROJECT-LBMS.git
cd IFQ636-PROJECT-LBMS
```

### Backend

```bash
cd backend
npm install
```
### Backend Configuration

### Backend Environment Variables

Create a `.env` file inside the `backend` directory with the following configuration:

```env
MONGO_URI=your_mongodb_atlas_connection_string
JWT_SECRET=your_secure_jwt_secret
PORT=5001
```

| Variable | Description |
|---|---|
| `MONGO_URI` | MongoDB Atlas database connection string (required) |
| `JWT_SECRET` | Secret used for JWT authentication (required) |
| `PORT` | Backend server port (optional, defaults to 5001) |

**Security:** Never commit the `.env` file or actual credentials to GitHub.

Start the backend:

```bash
npm start
```

### Frontend

Open another terminal:

```bash
cd frontend
npm install
npm start
```

The frontend connects to the backend REST API.

## 5. Deployment

The application has been deployed and functionally tested on **AWS EC2 (Ubuntu)**.

- Nginx serves the React production build.
- PM2 manages the Node.js backend on port 5001.
- MongoDB Atlas provides the database.
- GitHub Actions performs CI checks.

**Live Application:** [Insert AWS EC2 deployment URL]

### Manual Deployment (EC2)

The app is deployed by hand to one or more EC2 instances (Ubuntu). Every instance runs the same commit and points at the same MongoDB Atlas database with the same `JWT_SECRET`, so a load balancer can send users to any of them.

**Server layout** (the same on every instance):

| Item | Location |
|---|---|
| Repository clone | `~/apps/IFQ636-PROJECT-LBMS` (on branch `main`) |
| Backend environment file | `~/apps/IFQ636-PROJECT-LBMS/backend/.env` (`chmod 600`) |
| Backend process | PM2 process `lbms-backend` |
| Frontend build | `/var/www/lbms` (owned by `ubuntu`) |
| Nginx site | `/etc/nginx/sites-available/lbms`, HTTP on port 80 |

> EC2 public IPs change every time an instance starts. Look up each instance's current **Public IPv4 address** in the AWS console, and make sure your own IP is allowed for SSH (port 22) in the instance's security group before you start.

#### One-time server setup

Only needed on a new instance.

1. Install Node.js 22, PM2 and Nginx. Then run `pm2 startup` and the command it prints, so PM2 starts on boot.
2. Clone the repository and create the backend `.env`:
   ```bash
   mkdir -p ~/apps && cd ~/apps
   git clone https://github.com/mdarifqut/IFQ636-PROJECT-LBMS.git
   nano IFQ636-PROJECT-LBMS/backend/.env   # MONGO_URI, JWT_SECRET, PORT
   chmod 600 IFQ636-PROJECT-LBMS/backend/.env
   ```
   Use the **same** `MONGO_URI` and `JWT_SECRET` on every instance. `PORT` is normally `5001`. Use another port (e.g. `5002`) if 5001 is already taken on that server.
3. Create the web folder:
   ```bash
   sudo mkdir -p /var/www/lbms && sudo chown ubuntu:ubuntu /var/www/lbms
   ```
4. Create `/etc/nginx/sites-available/lbms`. The `proxy_pass` port must match `PORT` in `.env`.
   ```nginx
   server {
       listen 80 default_server;
       listen [::]:80 default_server;
       server_name _;

       root /var/www/lbms;
       index index.html;

       location /api/ {
           proxy_pass http://127.0.0.1:5001;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }

       location / {
           try_files $uri /index.html;
       }
   }
   ```
   Then enable it:
   ```bash
   sudo ln -s /etc/nginx/sites-available/lbms /etc/nginx/sites-enabled/lbms
   sudo nginx -t && sudo systemctl reload nginx
   ```
5. Start the backend for the first time:
   ```bash
   cd ~/apps/IFQ636-PROJECT-LBMS/backend
   npm ci --omit=dev
   pm2 start server.js --name lbms-backend
   pm2 save
   ```

#### Deploying a new version

Repeat for **each** instance. Deploy one instance at a time so the load balancer keeps serving users from the other.

**1. Build the frontend once, on your own machine.** The build is too heavy for a 1 GB instance. One build also guarantees every instance serves identical files.

```bash
git fetch origin && git checkout main && git pull
cd frontend
npm ci
CI=false npm run build
```

**2. Copy the build to each instance** (Git Bash on Windows, or any Linux/macOS terminal):

```bash
tar -C build -czf - . | ssh -i <your-key> ubuntu@<EC2_IP> \
  'rm -rf /var/www/lbms/* && tar -xzf - -C /var/www/lbms'
```

Skip this step if the release has no changes under `frontend/`.

**3. Update and restart the backend on each instance:**

```bash
ssh -i <your-key> ubuntu@<EC2_IP>
cd ~/apps/IFQ636-PROJECT-LBMS
git pull --ff-only origin main
cd backend
npm ci --omit=dev
pm2 restart lbms-backend --update-env
pm2 save
```

**4. Verify each instance:**

```bash
curl http://<EC2_IP>/api/health   # 200 {"status":"ok","database":"connected"}
curl -I http://<EC2_IP>/          # 200
pm2 ls                            # lbms-backend: online (on the server)
```

`/api/health` returns `503` while the database is not connected and `502` if the backend is down. The load balancer target group uses the same path as its health check (`HTTP`, port 80, path `/api/health`, success code `200`).

#### Rolling back

On each instance, check out the previous commit and restart the backend:

```bash
cd ~/apps/IFQ636-PROJECT-LBMS
git checkout <previous-commit>
cd backend && npm ci --omit=dev && pm2 restart lbms-backend
```

If the release also changed the frontend, rebuild the frontend from that same commit and copy it over again (steps 1 and 2). Run `git checkout main` before the next normal deploy.

## 6. Version Control and Release

Development was managed using Jira issues, Git feature branches, commits and GitHub pull requests.

Key development areas include:
- User Management
- Catalogue Management
- Book Borrowing Management
- CI configuration

**Release:** `v1.0.0` — First working AWS EC2 deployment.


## 8. Starter Project Acknowledgement

This application was developed using the QUT IFQ636 sample application as its starting point.

**Original repository:** https://github.com/nahaQUT/sampleapp_IFQ636
