# NestJS API

REST API built with NestJS, Prisma and SQLite. Covers authentication with JWT (access + refresh tokens), role-based authorization, product management with image upload, and ownership enforcement.

## Tech stack

- **NestJS 11** — framework
- **Prisma 7** + **better-sqlite3** — ORM + database
- **Passport** — authentication strategies (local, JWT access, JWT refresh)
- **bcrypt** — password hashing
- **Multer** — file upload
- **class-validator / class-transformer** — request validation
- **Jest** — unit tests

## Data model

```
User
  id, email (unique), password, role (CUSTOMER | ADMIN)
  hashedRefreshToken, products[]

Product
  id, name, slug (unique), description, price, imageUrl
  userId → User
```

## Environment variables

Create a `.env` file at the project root:

```env
DATABASE_URL="file:./dev.db"
PORT=3000
NODE_ENV=development

JWT_ACCESS_SECRET=your_access_secret
JWT_ACCESS_EXPIRES_IN=15m

JWT_REFRESH_SECRET=your_refresh_secret
JWT_REFRESH_EXPIRES_IN=7d

SALT_ROUNDS=10
```

## Setup

```bash
npm install

# apply migrations and generate Prisma client
npx prisma migrate dev

# seed the database (creates admin + customer users and 10 products)
npm run seed
```

Seed credentials:

| Email | Password | Role |
|---|---|---|
| admin@admin.com | admin123 | ADMIN |
| user@user.com | user1234 | CUSTOMER |

## Running

```bash
# development (watch mode)
npm run start:dev

# production
npm run start:prod
```

The API is available at `http://localhost:3000/api`.

Static uploads are served at `http://localhost:3000/uploads`.

## API endpoints

### Auth

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/auth/register` | — | Register a new user (CUSTOMER role) |
| POST | `/api/auth/login` | — | Login, returns access + refresh tokens |
| POST | `/api/auth/refresh` | Refresh token | Issue new token pair |
| POST | `/api/auth/logout` | Refresh token | Invalidate refresh token |

### Public products

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/products` | — | List products (supports `name`, `page`, `limit`) |
| GET | `/api/products/my-products` | Access token | List products owned by the logged-in user |
| GET | `/api/products/:slug` | — | Get product by slug |

### Admin products (`ADMIN` role required)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/admin/products` | Access token | Create product |
| GET | `/api/admin/products` | Access token | List products (paginated) |
| GET | `/api/admin/products/by-email?email=` | Access token | List products by owner email |
| GET | `/api/admin/products/:id` | Access token | Get product by id |
| PATCH | `/api/admin/products/:id` | Access token | Update product (owner only) |
| DELETE | `/api/admin/products/:id` | Access token | Delete product (owner only) |
| POST | `/api/admin/products/:id/image` | Access token | Upload product image (owner only) |

## Authorization rules

- `register` creates users with `CUSTOMER` role. Role changes must be done via seed or direct DB access.
- Admin routes require `ADMIN` role via `RolesGuard`.
- `update`, `remove` and `uploadImage` check product ownership — only the user who created the product can modify or delete it (returns `403` otherwise).

## Tests

```bash
# unit tests
npm run test

# unit tests in watch mode
npm run test:watch

# coverage report
npm run test:cov

# e2e tests
npm run test:e2e
```

## Project structure

```
src/
├── auth/               # JWT + local strategies, guards, decorators, filters
├── common/             # Shared errors and exception filters
├── config/             # Env validation and config factories
├── prisma/             # PrismaService and module
├── products/
│   ├── admin/          # Admin CRUD, ownership guard, image upload
│   └── public/         # Public read endpoints
└── users/              # UsersService (create, find, update refresh token)

prisma/
├── schema.prisma
└── seed.ts
```
