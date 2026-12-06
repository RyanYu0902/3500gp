# SwiftRoute Logistics

SwiftRoute is a logistics-management prototype built with React, Next.js and PostgreSQL. Customers can book and track shipments and report shipping failures or wrong goods. Administrators can update shipment status, review reports and record resolutions. Public tracking does not show names, contact details, street addresses or private issue reports.

Administrators can create shipments for registered customers, edit or cancel active orders, and assign available delivery staff. Delivery staff can move their own assignments through `Assigned` → `In Transit` → `Delivered`. New orders start at `Pending`; existing customer bookings and historical statuses remain supported. Administrators can create inventory items and update quantities. Dashboards show order totals and counts by status. Status changes record the responsible user and generate in-app notifications for the customer; assignment and cancellation also notify the assigned delivery staff. Historical imported events may not have a recorded user.

The application is a prototype: it does not dispatch couriers, process payments, arrange replacements or refunds, or provide live carrier tracking.

## How the code is organized

The application keeps its Next.js and PostgreSQL architecture:

- `app/` contains the pages and the API route that handles form submissions.
- `components/` contains reusable parts of the pages, such as the tracking form.
- `lib/` contains database access, the SQL schema, login security and shipment rules.
- `scripts/` contains database setup and account-management commands.

For example, when a customer creates a shipment, the form in `app/ship/page.js` sends the details to `app/api/[...path]/route.js`. The route validates the details using `lib/rules.js`, saves them through `lib/db.js`, and redirects the customer to the shipment page.

## Run locally

The app needs Node.js 20.9 or newer, npm, and a running PostgreSQL server. The following instructions use [Postgres.app](https://postgresapp.com/) on macOS. Other PostgreSQL installations work too, but their database creation and connection settings may differ.

### First-time setup on macOS

1. Install Node.js and [Postgres.app](https://postgresapp.com/). Open Postgres.app and click **Initialize** if it is a new installation. Keep its server running on port `5432`.
2. Open Terminal and change into the project folder. Replace the example path with the folder containing this README:

   ```bash
   cd /path/to/3500gp
   npm ci
   ```

3. Create an empty database named `swiftroute`. If Postgres.app is in a different location, change the path to match. Skip this command if you have already created the database.

   ```bash
   /Applications/Postgres.app/Contents/Versions/latest/bin/createdb -h localhost swiftroute
   ```

   If Postgres.app is in your user Applications folder instead, use `~/Applications/Postgres.app/Contents/Versions/latest/bin/createdb -h localhost swiftroute`.

4. Create `.env.local` from `.env.example` if it does not already exist:

   ```bash
   test -e .env.local || cp .env.example .env.local
   ```

   Open `.env.local` in a text editor and set these two lines:

   ```dotenv
   DATABASE_URL=postgresql://localhost:5432/swiftroute
   APP_ORIGIN=http://localhost:3000
   ```

   This connection uses your macOS username and Postgres.app's default local authentication. Local trust authentication permits other users on the same computer to access the database, so use it only for local development. If your PostgreSQL server requires a different username or password, use its connection string instead; the format is shown in `.env.example`. Do not share or commit `.env.local`.

5. Create the tables in the new database:

   ```bash
   npm run db:init
   ```

The database starts empty. Existing SQLite or other database files are not imported automatically.

### First-time setup on Windows

1. Install Node.js and [PostgreSQL](https://www.postgresql.org/download/windows/), including pgAdmin. Remember the PostgreSQL password chosen during installation and ensure the server is running.
2. In pgAdmin, connect to the local server and create an empty database named `swiftroute`.
3. Open PowerShell in the project folder and install dependencies:

   ```powershell
   npm ci
   if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
   ```

4. Open `.env.local` in a text editor. Replace the username and password in `DATABASE_URL` with your PostgreSQL credentials, and keep `APP_ORIGIN=http://localhost:3000`. If the username or password contains URL-reserved characters, percent-encode them in the connection string.
5. Run `npm run db:init` to create the tables. Then follow the start instructions below.

### Start the app

Each time you want to run the app, start the PostgreSQL server, open Terminal in the project folder, and run:

```bash
npm run dev
```

Open http://localhost:3000 in your browser. Keep the terminal open while using the app; press `Ctrl+C` to stop it. Use `localhost`, not `127.0.0.1`, so form submissions match `APP_ORIGIN`.

Register on the website to create a customer account. To use administrator features, create an administrator as described below. If a database connection is refused, check that PostgreSQL is running on the host and port in `.env.local`. If port 3000 is already in use, stop the other app or use the existing instance.

### Create an administrator

Run these commands in the project folder on macOS. Choose your own username and email; the password prompt does not display what you type. The password must be 12–128 characters.

```bash
export ADMIN_NAME='Administrator'
export ADMIN_USERNAME='admin'
export ADMIN_EMAIL='admin@example.com'
read -s ADMIN_PASSWORD
export ADMIN_PASSWORD
npm run db:admin
unset ADMIN_PASSWORD
```

Sign in on the website with the administrator username or email and the password you entered. These commands create an account; running them again with the same username or email will fail.

On Windows, use PowerShell instead:

```powershell
$env:ADMIN_NAME = 'Administrator'
$env:ADMIN_USERNAME = 'admin'
$env:ADMIN_EMAIL = 'admin@example.com'
$password = Read-Host 'Administrator password' -AsSecureString
$credential = [System.Management.Automation.PSCredential]::new('admin', $password)
$env:ADMIN_PASSWORD = $credential.GetNetworkCredential().Password
npm run db:admin
Remove-Item Env:ADMIN_PASSWORD
Remove-Variable password, credential
```

### Existing PostgreSQL databases

For an existing PostgreSQL installation, back up the database and rerun `npm run db:init` before starting the updated app. This adds the new columns and tables without deleting existing shipments. Stop older app instances while upgrading. Former dispatcher accounts are converted to customer accounts and their active sessions are revoked; their accounts and historical records are retained, but they no longer have staff access. Create separate administrator accounts if needed.

Existing `driver` roles are migrated to `delivery_staff`; account credentials, sessions and shipment assignments are retained. The existing `shipments.driver_id` column remains in use for compatibility.

### Set up dispatch operations

Create staff accounts from a trusted terminal. Set a unique `STAFF_PASSWORD` environment variable of at least 12 characters, then run these commands with your own values:

```bash
npm run db:operations -- staff delivery_staff staff1 staff@example.com "Staff Name"
npm run db:operations -- availability delivery_staff staff1 false
```

Use a different password for each account and avoid exposing credentials in source control or shell history. Users sign in with their username or email. Existing imported accounts without usernames can continue signing in with email. Staff accounts are not created through public registration. A delivery staff member is unavailable if explicitly marked unavailable or assigned to an active shipment; delivery or cancellation releases the staff member for another assignment. Changing availability does not cancel an existing assignment.

Administrators select an existing customer by email when creating a shipment. Administrators use **Dispatch operations** to search, edit or cancel active orders and assign available delivery staff. Delivered or cancelled orders cannot be edited or cancelled. Vehicle selection is no longer required; existing vehicle data is retained. Delivery staff only see and update their own assignments. Only administrators may view or update inventory. Inventory updates reject stale edits rather than silently overwriting a newer change. Customers see their own shipment notifications in their dashboard; notifications are in-app only, not email or SMS.

## Build

```bash
npm run build
```

## Internet deployment

Deploy the Next.js app to a Node.js host or a platform that supports Next.js server rendering and route handlers, and connect it to a managed PostgreSQL database. Set `DATABASE_URL` and `APP_ORIGIN` as server-side environment variables. `APP_ORIGIN` must be the exact public HTTPS origin, for example `https://example.com`, with no path or trailing slash. Set up the database schema with `npm run db:init` from a trusted environment before starting the deployment. Ensure your database connection uses the TLS settings required by your provider.

Before exposing this prototype publicly, add account verification and password reset, rate limiting, monitoring and backups, and conduct a security review. Keep credentials and database access private; use HTTPS and a strong unique administrator password. Hosting and a domain are not configured by this repository.

## Privacy and workflow

Issue reports and resolution notes are private to the shipment owner and operations. Reporting or resolving an issue does not automatically change the tracking status. Admin tracking notes are public, so they must not contain personal or sensitive information. Delivery estimates are illustrative, and all status updates are manual.
