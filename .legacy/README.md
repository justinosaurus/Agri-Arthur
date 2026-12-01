# AgriDistribute — Smart Agricultural Product Distribution Management System

Node.js + Express + MySQL, with a Bootstrap 5 / vanilla JS frontend. Roles: **Administrator, Farmer/Supplier, Distributor, Buyer**.

## 1. Setup (Windows / XAMPP / MySQL Workbench)
1. Install **Node.js 18+** and **MySQL** (XAMPP's MySQL/MariaDB works). Start MySQL.
2. In this folder: `npm install`
3. Copy `.env.example` to `.env` and fill in `DB_USER`, `DB_PASSWORD` and a long random `SESSION_SECRET`  
   (generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).
4. Create the database — **either** `npm run db:init` **or** import `database/schema.sql` in phpMyAdmin / Workbench.
5. Create the first administrator (prompts for name, email, password): `npm run create-admin`
6. `npm start` → open http://localhost:3000

There are **no preset accounts and no sample data**. Register Supplier / Distributor / Buyer accounts from the Register page, then add products, etc. The only seeded rows are the 4 roles and 5 starter product categories (editable by the admin).

## 2. How the system works
| Step | Who | What happens |
|---|---|---|
| Add product + photo, set stock | Supplier (or Admin) | Image stored in `uploads/products`, path saved in MySQL |
| Place order | Buyer | Cart is split into one order per supplier; totals calculated on the server |
| Confirm → Processing → Ready for Distribution | Supplier / Admin | **Stock is deducted on Confirm** (row-locked, can never go negative); cancelling restores stock |
| Assign delivery | Distributor (takes it) or Admin (assigns) | Creates a delivery with a tracking timeline |
| In Transit → Delivered / Failed / Returned | Distributor / Admin | Order status follows automatically; *Returned* cancels the order and restores stock |
| Reports, CSV export, activity log | Admin / Supplier / Distributor | All figures are queried from MySQL |

Order statuses: Pending, Confirmed, Processing, Ready for Distribution, In Transit, Delivered, Cancelled.

## 3. Security measures
bcrypt password hashing (cost 12) · sessions stored in MySQL (httpOnly, SameSite cookie, session regenerated on login, expiry + rolling) · CSRF token on every state-changing request · role-based authorization on every API route and on protected pages · server-side validation of all input · parameterized/prepared SQL everywhere · output escaping (XSS) + strict Content-Security-Policy via Helmet (no inline scripts, no third-party hosts — Bootstrap/Chart.js are served locally so it works offline) · rate limiting (login 10 failures / 15 min, registration, password reset, general API) · uploads: JPG/PNG/WEBP only, real file-signature check, 3 MB limit, random file names, old files deleted on replace/remove · generic login / reset responses (no account enumeration) · CSV export neutralises spreadsheet-formula injection · secrets only in `.env` · no admin self-registration (admin created via CLI).

## 4. Password reset
Reset links are valid 1 hour and single-use. If `SMTP_*` is set in `.env` the link is emailed; otherwise (local demo) it is **printed in the server console**.

## 5. Tests
* `TEST_ADMIN_EMAIL=… TEST_ADMIN_PASSWORD=… npm test` — 100+ end-to-end API checks (auth, roles, CSRF, uploads, stock sync, concurrency, workflow, reports). Run against a running server; it creates accounts/products prefixed “ZZ Test”.

## 6. Production notes
Set `NODE_ENV=production`, `COOKIE_SECURE=true` (serve over HTTPS), `TRUST_PROXY=true` behind a proxy, and use a dedicated MySQL user instead of root.

## 7. Project structure
```
server/  config/ middleware/ controllers/ models/ routes/ utils/   app.js server.js
public/  css/ js/ (api, ui, orderview, charts, pages/*) img/ *.html
database/schema.sql      scripts/ (init-db, create-admin)      tests/smoke.js      uploads/products
```
