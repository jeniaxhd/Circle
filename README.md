# Circle

Circle is an app for private communities. Each circle has its own members, posts, events, polls, and memories. Friends, families, and small teams can use it to plan a meetup, vote on what to do next, and keep a record of shared moments.

People join a circle by invitation. Its content is visible only to members, and a user can belong to several circles.

The repository currently contains a REST API and a local web interface for testing it. The interface lets you work with data, switch between accounts, and inspect HTTP requests and responses. The product UI is still in development.

## Features

- Email and password registration and login, with JWT authentication and Argon2 password hashing.
- Circles with member management and `OWNER`, `ADMIN`, and `MEMBER` roles. Invitations support expiry dates, usage limits, and revocation.
- Posts with comments and emoji reactions. Post lists use cursor pagination, with text search within each circle.
- JPEG and PNG uploads for posts, up to 5 MiB. Files live in S3-compatible storage and are accessed through temporary signed URLs.
- Events with going, maybe, and not going responses, plus an attendee list.
- Polls with answer options, vote counts, and the ability to close voting. Each member gets one vote.
- Memories with a date, text, and an image URL.

Members can create and read content in their circle. Only authors can edit or delete their posts, comments, events, polls, and memories. The owner manages roles and can delete the circle. Admins can update the circle description, manage invitations, and remove regular members.

## Architecture

The backend uses TypeScript and NestJS. PostgreSQL stores application data, with Prisma handling models and migrations. Redis and BullMQ handle background file deletion, and MinIO provides local S3-compatible storage.

When a post or an entire circle is deleted, image cleanup tasks are written to PostgreSQL in the same transaction. A scheduler sends them to BullMQ, and a worker deletes the files from storage, retrying failed attempts.

The test frontend is plain HTML, CSS, and JavaScript, with no build step or third-party dependencies. A small Node.js server serves the page and proxies `/api` requests to the backend.

```text
backend/
  src/                 API modules, authentication, storage, and background jobs
  prisma/              Database schema and migrations
  test/                E2E tests
  prisma7.config.ts    Prisma CLI configuration
frontend/
  app.js               API testing interface
  server.mjs           Local server and API proxy
docker-compose.yml     PostgreSQL, Redis, and MinIO
```

## Running locally

You need Node.js **24.15 or later in the 24.x release line**, npm, and Docker with Compose. Start from the repository root. The commands below use PowerShell; in other shells, replace `Copy-Item` with `cp`.

### 1. Configure the environment

```powershell
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
```

If the `.env` files already exist, edit them instead of copying over them.

Docker Compose reads the root `.env`. Add your PostgreSQL and MinIO credentials:

```dotenv
POSTGRES_PASSWORD=change-me-postgres
MINIO_ROOT_USER=circle-local
MINIO_ROOT_PASSWORD=change-me-minio
```

Set the connection details in `backend/.env`:

```dotenv
DATABASE_URL=postgresql://admin:change-me-postgres@localhost:5432/mydb
REDIS_URL=redis://localhost:6379
JWT_SECRET=replace-with-a-long-random-secret
S3_ENDPOINT=http://127.0.0.1:9000
S3_REGION=us-east-1
S3_BUCKET=circle
S3_ACCESS_KEY_ID=circle-local
S3_SECRET_ACCESS_KEY=change-me-minio
```

Replace the example passwords and `JWT_SECRET` with your own values. The password in `DATABASE_URL` must match `POSTGRES_PASSWORD`, and the S3 keys must match the MinIO credentials. URL-encode any special characters in the database password when putting it in the connection URL. The `.env` files are excluded from Git.

### 2. Start the services

```powershell
docker compose up -d
docker compose ps
```

Once MinIO is running, open its [console](http://127.0.0.1:9001), sign in with `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD`, and create a bucket named `circle`, or whatever you set in `S3_BUCKET`. The application does not create the bucket automatically. Keep it private; public access is not required.

Compose starts PostgreSQL, Redis, and MinIO. Start the backend and frontend separately.

### 3. Set up and start the API

```powershell
cd backend
npm ci
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
npm run start:dev
```

Prisma Client is generated in `backend/src/generated/prisma` and is excluded from Git. Regenerate it after changing the schema. The `--config` option is required because the configuration file is named `prisma7.config.ts`.

The API listens on [http://127.0.0.1:3000](http://127.0.0.1:3000). To use another port, set `PORT` in `backend/.env`.

### 4. Open the test interface

In another terminal, from the repository root:

```powershell
cd frontend
npm start
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). No dependency installation is needed for the frontend.

To try it out, register an account, create a circle, and add a post. Then create an invitation, add a second account using the account switcher, and accept the invitation. Switch between accounts to check circle access and try editing another user's content. HTTP status codes and JSON responses appear in the request log. The test interface currently uses Russian labels.

See [frontend/README.md](frontend/README.md) for custom port and API target settings.

## Checks and tests

From `backend`:

```powershell
npm run lint
npm test
npm run build
npm run test:e2e
```

E2E tests require a configured `backend/.env`, applied migrations, running PostgreSQL, Redis, and MinIO services, and an existing bucket. They use real services and create test records and files, so run them in a separate local environment. There is no need to start the API HTTP server separately.

From `frontend`:

```powershell
npm run check
npm test
```

## Current limitations

Post search uses case-insensitive substring matching; full-text search and ranking are not implemented. Circle ownership cannot be transferred yet, so an owner cannot leave their circle. Memories accept image URLs; file uploads are available for posts.

The local web interface stores tokens in the current tab's `sessionStorage` and is intended for development. See the [Prisma schema](backend/prisma/schema.prisma) for the data models and their relationships.
