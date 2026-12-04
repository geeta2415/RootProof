# RootProof API tests

The suite uses Node's built-in test runner, so it adds no testing dependencies.
It combines fast unit tests for the certificate/cancellation services with
read-only smoke checks against the deployed API and authenticated role checks.

## Setup

From the `server` directory:

```sh
cp .env.test.example .env.test.local
```

On Windows PowerShell:

```powershell
Copy-Item .env.test.example .env.test.local
```

Add the three existing demo account emails and passwords to `.env.test.local`.
Keep that file private; Git ignores it. The suite never creates or edits a
project, purchase, proof submission, or password on the deployed database.

Run everything with:

```sh
npm test
```

By default, API checks target `https://rootproof-api.onrender.com`. To test a
local server instead, set `API_BASE_URL=http://localhost:5000` in the private
test environment file and start the server separately. Render may take longer
on the first request if its service is asleep; `API_TIMEOUT_MS` controls the
per-request timeout.

If no role credentials are configured, unit tests and unauthenticated API
checks still run, while the business, owner, and verifier suites are reported
as skipped. For full role coverage, configure all three demo accounts.

## Coverage

- Authentication validation, invalid credentials, forgot-password privacy
  response, and invalid/expired reset-token input.
- Unauthenticated access and role restrictions for business, owner, and
  verifier routes.
- Business browsing/filter validation, project details, purchase history,
  and certificate readiness where the account has matching existing records.
- Owner purchase/proof input validation and verifier queue ordering/rejection
  validation.
- Unit-level cancellation transaction behavior and refusal of cancelled or
  certified purchases.
- Unit-level certificate generation preconditions, PDF output, and upload call.

Live checks use only GET requests, validation failures that return before any
write, or a forgot-password request for a unique `.invalid` address. State
changing workflows (creating a purchase/project, uploading proof, approving or
rejecting real submissions, and changing a password) are deliberately left to
the dedicated test database or manual demo flow.
