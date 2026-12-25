# Task 3 – E-Commerce Web Application

A full-stack e-commerce application with an Express.js backend and a local SQLite database. It does **not** require a MongoDB Atlas account.

## Features
- Product catalog, search and category filter
- Shopping cart and checkout with delivery address
- User registration and login (passwords hashed with bcrypt)
- JWT authentication and role-based user/admin access
- Product management for admin
- Order history, status tracking and admin order-status updates
- Stock validation and stock reduction when an order is placed
- SQLite database stored locally in `data/store.sqlite`

## Requirements
- Node.js 18 or newer
- VS Code (recommended)

## Run the project
1. Extract the ZIP folder.
2. Open the extracted `Task3_Ecommerce_SQLite` folder in VS Code.
3. Open **Terminal → New Terminal**.
4. Run `node -v` to check Node.js.
5. Run `npm install`.
6. Run `npm start`.
7. Open `http://localhost:3000` in your browser.

The SQLite database file is created automatically in the `data` folder on first run.

## Admin setup
For a local demo, create an admin user using the one-time script after installing dependencies:
- Copy `.env.example` to `.env`.
- Change `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `JWT_SECRET` in `.env` privately on your own computer.
- Run `npm run seed:admin`.
- Run `npm start`.
- Sign in with the admin email and password you configured.

Do not publish `.env` or share passwords, tokens, or database files publicly. The `.env` file is ignored by Git.

## API overview
- `GET /api/health`
- `GET /api/products`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/orders`
- `GET /api/orders`
- `PATCH /api/orders/:id/status` (admin)
- `POST /api/admin/products` (admin)
- `DELETE /api/admin/products/:id` (admin)

## Notes
This is a local-development/demo setup. For public deployment, configure a strong secret, HTTPS, production hosting, backups, and a managed database. Do not use the demo fallback JWT secret in production.
