# Agri-Arthur Laravel Migration Prompt Pack

Use these prompts in separate AI sessions or separate turns. Do not ask the next prompt to begin until the verification steps in the previous prompt pass. Start each prompt with: "Work only in this repository root. Treat `.legacy/` as read-only reference material. Keep MySQL/MariaDB as the application database; do not convert the app or its test configuration to SQLite."

The Laravel target is the repository root. The source implementation is under `.legacy/` and is a Node.js/Express/MySQL application:

- `.legacy/server/routes/index.js` defines the API routes.
- `.legacy/server/controllers/` contains the application use cases.
- `.legacy/server/models/` contains inventory, order, product, and user queries.
- `.legacy/server/middleware/` contains authorization, CSRF, uploads, and error handling.
- `.legacy/database/schema.sql` defines the legacy schema and starter roles/categories.
- `.legacy/public/` contains the current HTML and vanilla JavaScript UI.
- `.legacy/README.md` describes the workflow and security requirements.

The converted application must use Laravel Blade for all frontend rendering. Use server-rendered forms, Blade components/layouts, Laravel validation, and Laravel authorization. Remove or simplify excessive animations and nonessential UI effects rather than recreating every visual detail. Preserve important behavior, status workflows, data integrity, role permissions, and validation.

**Database requirement for every prompt:** The legacy application uses MySQL. Keep MySQL/MariaDB as the Laravel application's database, including `.env.example`, `config/database.php` defaults, and PHPUnit/test configuration. Do not change the app, tests, or migrations to SQLite. Preserve MySQL-compatible types, constraints, indexes, transactions, and locking. Run database tests against a dedicated MySQL/MariaDB test database; never run destructive test commands against a real or development database.

---

## Prompt 0 - Migration baseline and implementation inventory

```text
Work only in this repository root. Treat `.legacy/` as read-only reference material. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

First, inspect and summarize the migration baseline without changing application code:

1. Read `.legacy/README.md`, `.legacy/database/schema.sql`, and `.legacy/server/routes/index.js`.
2. Read the Laravel root `composer.json`, `routes/web.php`, and the existing models/migrations/controllers under `app/` and `database/`.
3. Inspect `.legacy/server/controllers/`, `.legacy/server/models/`, `.legacy/server/middleware/`, and `.legacy/public/`.
4. Create an implementation inventory covering:
   - public pages and protected pages
   - four roles and their permissions
   - entities and relationships
   - order and distribution state machines
   - server-side validation and CSRF behavior
   - file uploads
   - reports and CSV exports
   - password reset behavior
   - existing Laravel features that can replace Node features
5. Identify ambiguities or missing legacy behavior instead of guessing.
6. Note the Laravel project's current database defaults and identify any SQLite configuration that must be changed to MySQL/MariaDB during the migration.

Do not edit `.legacy/`, create the implementation, or modify application code in this prompt. Stop after presenting a concise migration plan and an ordered prompt checklist.
```

---

## Prompt 1 - Laravel schema and domain foundation

```text
Work only in this repository root. Treat `.legacy/` as read-only reference material. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Implement the Laravel database foundation based on `.legacy/database/schema.sql`.

Tasks:
1. Create migrations for roles, users, password reset support, categories, products, inventory, inventory transactions, orders, order items, order status history, distributions, distribution tracking, and activity logs.
2. Preserve the legacy MySQL/MariaDB schema's constraints and relationships using Laravel migrations. Do not rewrite these migrations for SQLite compatibility.
3. Replace the legacy session table dependency with Laravel's supported session setup.
4. Create Eloquent models for the domain entities with fillable/guarded fields, casts, and relationships.
5. Create a seeder for the four roles and five starter categories. Do not seed any user accounts or fake business data.
6. Update the default Laravel user model to support the legacy role relationship, profile fields, status, contact, address, and last-login data where appropriate.
7. Add factories only for entities needed by tests.
8. Configure `.env.example`, `config/database.php`'s default, and PHPUnit/test environment for MySQL/MariaDB, using the existing `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, and `DB_PASSWORD` variables. Tests must use an explicitly named, dedicated test database and must not silently fall back to SQLite.

Do not implement routes or UI yet. Do not copy the legacy SQL into PHP without adapting it to Laravel migrations and conventions.

Verification:
- Run migrations fresh on a dedicated MySQL/MariaDB test database, not SQLite.
- Run the seeder on a fresh database.
- Run `php artisan migrate:fresh --seed`.
- Verify foreign keys and important indexes.
- Run the relevant test suite or create focused model/relationship tests.
- Leave an accurate summary of the resulting schema and any legacy constraint intentionally adapted or omitted.
```

---

## Prompt 2 - Authentication, authorization, and account flows

```text
Work only in this repository root. Build only authentication/account functionality in this prompt. Treat `.legacy/` as read-only reference. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Study:
- `.legacy/server/controllers/authController.js`
- `.legacy/server/controllers/userController.js`
- `.legacy/server/middleware/auth.js`
- `.legacy/server/routes/index.js`
- `.legacy/README.md` password reset and security sections

Implement in Laravel:
1. Registration for Supplier, Distributor, and Buyer only. Prevent public Administrator registration.
2. Login/logout with Laravel's session authentication and active-user enforcement.
3. Profile update and password change with current-password validation.
4. Password reset request and reset completion, using Laravel's standard password broker/notifications. Generic responses must reduce account enumeration.
5. Role authorization using policy/gate middleware patterns. The legacy roles are Administrator, Farmer/Supplier, Distributor, and Buyer.
6. A Blade login page, registration page, forgot-password page, reset-password page, and profile/password section.
7. Server-side CSRF protection is mandatory for all mutations.
8. Rate-limit login and sensitive account actions according to the legacy limits where practical.
9. Update `last_login` on successful login and log relevant account activity.
10. Admin-only user listing, creation, viewing, editing, activation/inactivation, and role assignment.

Do not implement products or orders yet.

Security requirements:
- Use Laravel password hashing.
- Invalidate sessions appropriately after password/role changes.
- Never expose whether an account exists.
- Keep reset tokens hashed and single-use.
- Use authorization middleware/policies for every protected route.

Verification:
- Add feature tests for public registration roles, admin-only registration/user management, login/logout, inactive users, profile/password changes, forgot/reset, and CSRF protection.
- Add policy tests for role access.
- Run the smallest relevant PHPUnit/Pest suite, then `php artisan test` if practical.
```

---

## Prompt 3 - Blade shell, navigation, and role dashboards

```text
Work only in this repository root. Use only server-rendered Laravel Blade. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Study the page structure and role behavior in:
- `.legacy/public/index.html`
- `.legacy/public/login.html`
- `.legacy/public/dashboard.html`
- `.legacy/public/page.html`
- `.legacy/public/marketplace.html`
- `.legacy/public/reports.html`
- `.legacy/public/css/styles.css`
- `.legacy/public/js/page.js`
- `.legacy/public/js/dashboard.js`
- `.legacy/public/js/landing.js`
- `.legacy/public/js/auth.js`

Create a clean Blade application shell and role-aware navigation:
1. Public landing page and public catalog entry.
2. Layouts for guest, buyer, supplier, distributor, and admin views.
3. Dashboard routes for staff and marketplace route for buyers.
4. Server-rendered role-specific navigation and page guards.
5. Shared flash-message, validation-error, empty-state, breadcrumb, and confirmation patterns.
6. Recreate essential Bootstrap-style structure but remove excessive effects, animations, and decorative JavaScript from the legacy UI.
7. Use Blade components for repeated cards, tables, badges, status labels, and action forms.
8. Do not create a separate SPA or copy API-fetching JavaScript as the primary rendering mechanism.

Keep routes clear and RESTful. Use existing controllers/services/models; do not add placeholder routes that are not implemented.

Verification:
- Visit each public/protected route as guest, every role, and inactive users.
- Confirm unauthorized role access redirects or receives 403 consistently.
- Confirm forms use CSRF and validation errors render visibly.
- Add feature tests for route access and Blade output.
- Run a frontend build only if assets changed.
```

---

## Prompt 4 - Categories and public marketplace

```text
Work only in this repository root. Implement categories and the public marketplace slice. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Study:
- `.legacy/server/controllers/categoryController.js`
- `.legacy/server/controllers/publicController.js`
- `.legacy/server/controllers/productController.js`
- `.legacy/public/marketplace.html`
- `.legacy/public/js/marketplace.js`
- `.legacy/public/js/api.js`

Implement:
1. Public category and product listings.
2. Category filtering and text search using Laravel query techniques.
3. Only available products with positive inventory in the public buyer marketplace.
4. Product details page with image, unit, price, supplier, category, and stock information.
5. Admin CRUD for categories with duplicate-name and in-use protection.
6. Admin/supplier product listing and detail pages.
7. Marketplace pagination and server-side sorting.
8. Blade forms and flash messages for category/product management.

Do not implement cart or checkout in this prompt. Do not turn the public marketplace into an API-only JavaScript page.

Verification:
- Test category uniqueness and update/delete behavior.
- Test search/category filtering and pagination.
- Test that unavailable products and out-of-stock products are not browsable for purchase.
- Test role restrictions for category and product routes.
```

---

## Prompt 5 - Products, uploads, inventory, and stock transactions

```text
Work only in this repository root. Implement products and inventory management. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Study:
- `.legacy/server/controllers/productController.js`
- `.legacy/server/controllers/inventoryController.js`
- `.legacy/server/models/productModel.js`
- `.legacy/server/models/inventoryModel.js`
- `.legacy/server/middleware/upload.js`
- `.legacy/public/js/pages/products.js`
- `.legacy/public/js/pages/inventory.js`

Implement:
1. Admin/supplier product create, edit, availability, and removal.
2. Suppliers may manage only their own products. Admin may manage all products.
3. Blade file input for product images.
4. Accept JPG, PNG, and WEBP, validate real file MIME/type behavior, and cap uploads at 3 MB.
5. Store files safely under Laravel storage/public conventions and delete old images only after successful replacement/removal.
6. Create an inventory row for every product.
7. Blade pages for inventory and inventory transaction history.
8. Stock adjustment for administrator/supplier with authorization and a recorded transaction.
9. Use supported Laravel transactions and locking for stock changes.
10. Prevent negative stock and enforce the legacy low-stock threshold behavior.

Add transaction types corresponding to initial, stock in, stock out, adjustment, order deduct, and order restore.

Important:
- Never allow a browser-supplied supplier_id to bypass ownership.
- Quote decimal quantities safely and preserve decimal precision.
- Validate image signatures/content rather than relying only on extension.

Verification:
- Feature tests for supplier ownership, admin override, upload validation, image replacement/removal, stock adjustment, negative stock, and transaction records.
- Test that a product deletion with inventory cannot leave broken inventory state.
- Run relevant tests and `php artisan storage:link` only if the application requires public image URLs.
```

---

## Prompt 6 - Cart, orders, status workflow, and stock locking

```text
Work only in this repository root. Implement the buyer cart and order workflow. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Study:
- `.legacy/server/controllers/orderController.js`
- `.legacy/server/models/orderModel.js`
- `.legacy/public/js/pages/orders.js`
- `.legacy/public/js/orderview.js`
- `.legacy/public/js/marketplace.js`
- `.legacy/README.md` order workflow section

Implement:
1. A buyer cart stored in Laravel session, with quantity updates and removal.
2. Server-side recalculation of totals; never trust submitted prices or subtotals.
3. Checkout grouped by supplier, creating one order per supplier and preserving item snapshots.
4. Generate unique order references.
5. The statuses must remain:
   Pending -> Confirmed -> Processing -> Ready for Distribution -> In Transit -> Delivered
   and Cancelled for cancellation/return paths.
6. Deduct stock exactly once when an order is confirmed, inside a database transaction with row locks.
7. Restore stock exactly once for cancellation or returned delivery.
8. Record order status history and activity for important transitions.
9. Blade order list/detail pages for buyer, supplier, and administrator.
10. Enforce who may place, edit, cancel, or advance an order.

Preserve the legacy rule that buyer edits/cancellation apply only within allowed states. Confirm that Delivered or other terminal orders cannot be mutated casually.

Verification:
- Test cart totals, grouped checkout, insufficient stock, concurrent confirmation, exact-once stock deduction/restoration, status transitions, supplier ownership, and buyer/admin permissions.
- Test order snapshot fields and status history.
- Use database transactions and locking; do not rely on JavaScript-only checks.
- Run the relevant order test suite and a final targeted suite.
```

---

## Prompt 7 - Distribution and delivery workflow

```text
Work only in this repository root. Implement distribution and tracking. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Study:
- `.legacy/server/controllers/distributionController.js`
- `.legacy/public/js/pages/deliveries.js`
- `.legacy/server/routes/index.js`
- `.legacy/README.md` distribution workflow section

Implement:
1. Distribution references and one distribution per order.
2. Admin assignment and distributor self-acceptance where the legacy permits it.
3. Blade lists/details for admin, distributor, and relevant supplier visibility.
4. Distribution statuses: Assigned, In Transit, Delivered, Failed, Returned.
5. Tracking timeline entries for status changes.
6. Synchronize the parent order status:
   In Transit -> In Transit
   Delivered -> Delivered
   Returned -> Cancelled with stock restoration
7. Permit only Admin/Distributor to change distribution status where appropriate.
8. Prevent reassignment or status changes through invalid transitions.

Use the same database-transaction and locking discipline as stock/order code.

Verification:
- Test assignment, reassignment, self-acceptance, tracking, delivered, failed, and returned flows.
- Test exact-once stock restoration for returns.
- Test distributor/admin/supplier route permissions.
- Test duplicate distribution prevention and terminal-state protection.
```

---

## Prompt 8 - Reports, dashboard, activity logs, and CSV export

```text
Work only in this repository root. Implement reporting and operational views. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Study:
- `.legacy/server/controllers/reportController.js`
- `.legacy/public/reports.html`
- `.legacy/public/js/reports.js`
- `.legacy/public/js/charts.js`
- `.legacy/public/js/pages/activity.js`

Implement:
1. Role-aware dashboard summary and notification counts.
2. Report summary and dashboard extras for Admin/Supplier/Distributor.
3. Blade report pages with server-rendered tables and modest optional charts.
4. CSV export for permitted roles.
5. Neutralize CSV formula injection for user-controlled values.
6. Activity log list for Administrators.
7. Query-scoped results so suppliers see supplier data and distributors see relevant distributions, rather than cross-role data leakage.
8. Remove unnecessary Chart.js dependencies and dynamic effects if server-rendered HTML and simple tables satisfy the UX. If charts are retained, keep them optional and lightweight.

Verification:
- Add report query tests for role scoping.
- Test export headers, UTF-8/CSV encoding, formula neutralization, and empty datasets.
- Test admin-only activity visibility.
- Confirm dashboard counts match database state.
```

---

## Prompt 9 - Security hardening and legacy parity audit

```text
Work only in this repository root. Do not implement unrelated features in this prompt. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Perform a security and behavior audit of the converted Laravel application against `.legacy/`.

Review:
- routes and middleware
- all controllers/services/models
- Blade forms and uploads
- authentication/session configuration
- authorization policies/gates
- database transactions and locking
- activity logs and reset behavior
- reports/CSV export
- public and protected routes

Audit and fix:
1. CSRF on every state-changing form.
2. Route authorization at the route and object level.
3. Mass assignment and user-controlled identifiers.
4. Upload MIME/extension/signature/type and storage restrictions.
5. XSS-safe Blade output.
6. SQL injection through parameter binding/Eloquent.
7. Session fixation, logout, password change, and role-change behavior.
8. Rate limiting on login and sensitive operations.
9. Safe cookie/session settings for production.
10. Formula-injection protection in CSV exports.
11. Storage of passwords, reset tokens, secrets, and role/authorization data.
12. Race conditions for stock deduction/restoration and order confirmation.

Parity audit:
- Create a route and feature matrix comparing `.legacy/server/routes/index.js` to Laravel routes.
- Mark implemented, intentionally changed, or missing behavior.
- Resolve missing core behavior before final cleanup.

Verification:
- Run static analysis/build/lint if configured.
- Run all focused tests and the full Laravel test suite.
- Review the diff.
- Fix high-confidence bugs before documenting remaining deviations.
```

---

## Prompt 10 - Blade UI completion and legacy removal

```text
Work only in this repository root. Keep MySQL/MariaDB as the application and test database; do not convert to SQLite.

Complete the final Blade UI and migration cleanup.

Tasks:
1. Replace remaining placeholder or skeleton views with the role-specific Blade screens needed for full use.
2. Consolidate layouts, components, partials, route names, validation patterns, and flash messages.
3. Keep the interface functional and responsive but remove excessive UI effects, animations, and unnecessary client-side JavaScript.
4. Preserve essential interactions through server-rendered forms and Laravel redirects.
5. Ensure every image, status, empty state, error state, and success state is handled.
6. Update `.env.example`, `README.md`, and setup instructions for the Laravel application. Configure MySQL/MariaDB; do not retain SQLite as the default or change the test configuration to SQLite.
7. Provide Laravel seed/admin creation instructions. Do not auto-create a public admin account or expose credentials.
8. Do not delete `.legacy/` unless the user explicitly requests legacy removal in a separate prompt.
9. Make a final feature matrix showing legacy behavior and Laravel replacement.

Verification:
- Test the complete major flow:
  administrator setup -> supplier registration -> product/category creation -> inventory -> buyer registration -> cart -> checkout -> supplier confirmation -> distributor assignment/delivery -> reports/export
- Test a cancellation and a returned distribution restore stock.
- Run migration fresh and seed reference data on a dedicated MySQL/MariaDB database.
- Run `php artisan test`.
- Run `npm run build` if frontend assets are used.
- Inspect console/server logs for errors.
- Give a concise list of intentionally omitted legacy features or visual effects.
```

