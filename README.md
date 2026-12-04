# RootProof

RootProof is a web application for connecting businesses with local environmental projects and keeping the purchase, submitted evidence, and verifier decision together. Project owners list initiatives and upload evidence; businesses browse projects and submit simulated purchases; verifiers review submissions and approve or reject them. An approved purchase can receive a downloadable certificate recording the review.

RootProof is an academic software engineering project. Payments are simulated. A certificate records the application's review workflow; it is not an accredited carbon credit or independent measurement of environmental impact.

## Features

- Role-based accounts for businesses, project owners, and verifiers
- Project listings with filters for type, location, and price
- Purchase review and confirmation, with available units reserved by the API
- Owner project management and purchase/proof views
- Proof uploads, rejection reasons, and a limited resubmission flow
- Verifier approval and rejection workflows
- Certificate generation and download for certified purchases
- Password reset and password change flows
- API tests using Node.js's built-in test runner

## User workflow

1. A business browses active projects and submits a simulated purchase.
2. RootProof records the purchase as `pending` and reserves the requested units.
3. The project owner uploads evidence, moving the purchase to `under_review`.
4. A verifier reviews the submission. A first rejection returns the purchase to `pending`; a second rejection cancels it and restores the units.
5. On approval, RootProof generates a certificate and makes it available from purchase history.

## Technology

| Layer | Technology |
| --- | --- |
| Frontend | React and Vite |
| API | Node.js and Express |
| Database | PostgreSQL |
| Authentication | JWT and bcryptjs |
| Proof files and certificate PDFs | Cloudinary |
| Password reset email | Brevo email API |
| Deployment | Vercel (client), Render (API), Neon (PostgreSQL) |

## Repository layout

```text
client/                 React/Vite frontend
server/                 Express API
  routes/               API route handlers
  services/             Shared business services
  test/                 Automated API and service tests
  TESTING.md             Test setup, coverage, and safety notes
```

## Requirements

- Node.js and npm
- A PostgreSQL database configured with the RootProof schema
- Cloudinary credentials for proof uploads and certificate storage
- Email API credentials and a configured sender for password reset emails

## Local development

### 1. Clone the repository

```sh
git clone https://github.com/geeta2415/RootProof.git
cd RootProof
```

### 2. Configure the API

Create `server/.env` with the values required by the API. Use local or development credentials; never commit this file.

```dotenv
PORT=5000
DATABASE_URL=postgresql://USER:PASSWORD@HOST:PORT/DATABASE
JWT_SECRET=replace-with-a-long-random-secret
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
EMAIL_API_KEY=
EMAIL_FROM=
FRONTEND_URL=http://localhost:5173
```

Use a development PostgreSQL database containing the RootProof tables: `users`, `offset_projects`, `purchase_records`, and `verification_submissions`. The team currently uses a pre-provisioned Neon database; ask a project maintainer for development database access privately. If you create a separate local database, initialize it with the RootProof schema and demo seed data before starting the API. Do not put a database URL or credentials in this README.

### 3. Start the API

Open a terminal at the repository root. Install dependencies and start the API:

```sh
cd server
npm install
npm run dev
```

Leave this terminal running. The API is expected at `http://localhost:5000` in local development.

### 4. Configure and start the client

In `client/.env`, set the API base URL:

```dotenv
VITE_API_URL=http://localhost:5000
```

Open a **second terminal** at the repository root, then install dependencies and start Vite:

```sh
cd client
npm install
npm run dev
```

Open the local URL printed by Vite. The API base URL should not include an extra `/api` suffix if the client adds route paths itself.

## Automated tests

The API test suite uses Node.js's built-in test runner and adds no test-runner dependency. The repository must include `server/test/`, `server/.env.test.example`, and [`server/TESTING.md`](server/TESTING.md) for these instructions to work. See `server/TESTING.md` for full setup, coverage, and safety notes.

Open another terminal at the repository root and enter the `server` directory. Copy the example test configuration and add the demo account credentials to the local copy:

```sh
cp .env.test.example .env.test.local
npm test
```

In PowerShell:

```powershell
Copy-Item .env.test.example .env.test.local
npm test
```

Keep `.env.test.local` private and never commit credentials. Live API checks default to `https://rootproof-api.onrender.com`; set `API_BASE_URL=http://localhost:5000` in the private test configuration to check a locally running API instead. If role credentials are not configured, role-specific checks are skipped. The suite is designed to avoid changing deployed project, purchase, proof, and password data; consult `server/TESTING.md` before running it.

## API areas

The API is organized around authentication, project browsing, purchases, owner actions, verifier review, profile management, and password reset/change flows. Common route prefixes include `/api/auth`, `/api/browse`, `/api/purchases`, `/api/projects`, `/api/owner`, `/api/verifier`, `/api/profile`, and `/api/password`.

## Security notes

- Passwords are stored as bcryptjs hashes.
- JWT authentication and role checks protect restricted routes.
- Database queries should use parameterized values.
- Keep database, JWT, Cloudinary, and email credentials in environment variables, never in source control.
- Use demo accounts and non-sensitive data for presentations and testing.

## Deployment

The current hosted setup uses Vercel for the client, Render for the API, and Neon for PostgreSQL. Configure the environment variables in each host's project settings. The client and API deploy from their configured Git branches, so confirm both deployments contain the intended changes before performing a live smoke test.

## Team

- **Geeta:** account and verifier workflows
- **Misbah:** project owner workflows
- **Sausan:** business workflows, certificates, and password features
