# Parcel Tracker GPS

Real-time GPS parcel tracking: Spring Boot + PostgreSQL backend, browser-based customer, courier, admin and dispatch portals, plus an iOS/Android app for couriers, administrators and dispatchers.

## Run
Requires JDK 17+, Maven and PostgreSQL 16+. Install PostgreSQL directly on your computer (no Docker required), then start its service:

- **macOS:** install PostgreSQL 16 with `brew install postgresql@16`, then start it with `brew services start postgresql@16`.
- **Ubuntu/Debian:** install PostgreSQL with `sudo apt install postgresql`, then start it with `sudo systemctl enable --now postgresql`. Confirm the installed version is 16 or newer (`psql --version`).
- **Windows:** install PostgreSQL 16 or newer using the official installer at [postgresql.org/download/windows](https://www.postgresql.org/download/windows/). Keep the PostgreSQL command-line tools selected in the installer.

Create a dedicated database role and database. In a terminal, run `createuser -h localhost -U postgres --pwprompt --createdb parceltracker`, enter a strong database password when prompted, then run `createdb -h localhost -U postgres -O parceltracker parceltracker`. On Homebrew PostgreSQL, the administrator role is usually your macOS username instead of `postgres`; replace `postgres` in those commands with that role. On Linux, if local admin login requires the operating-system `postgres` account, prefix each command with `sudo -u postgres`.

In the same terminal that will run the backend, set the following values (replace the examples; don't commit real passwords):

```bash
export DATABASE_PASSWORD='your-database-password'
export PARCEL_ADMIN_USERNAME=admin
export PARCEL_ADMIN_PASSWORD='your-admin-password'
export PARCEL_BOOTSTRAP_COURIER_ID=courier-001
export PARCEL_BOOTSTRAP_PASSWORD='your-courier-password'
export TOMTOM_API_KEY='your-tomtom-api-key'
cd backend
mvn clean spring-boot:run
```

In Windows PowerShell, use `$env:NAME = 'value'` instead of `export` for each variable. All admin and courier passwords must be at least 12 characters. Keep the same terminal open so the backend inherits these variables. `TOMTOM_API_KEY` must be configured on the backend with TomTom Search and Routing access for address autocomplete and route-based quotes; keep it private and never put it in browser code. Addresses can still be entered manually when suggestions are unavailable, but route quotes require the key. For a managed PostgreSQL database, set `DATABASE_URL`, `DATABASE_USERNAME`, and `DATABASE_PASSWORD` instead; require TLS in the connection URL (for example, `?sslmode=require`). Flyway creates the schema on startup and Hibernate validates it. Existing MongoDB data is not automatically migrated.

**Installer (optional):** with JDK 17+, Maven and PostgreSQL running, the installer prompts for an admin username and password, a courier username (courier ID) and password, and an optional TomTom API key for address suggestions and route quotes. It creates the database role and database with a generated database password, builds the backend and writes a start script to `~/.parcel-tracker`. Usernames must differ and contain 1-255 letters, digits, dots, underscores or hyphens; passwords must contain 12-72 printable ASCII characters, including at least one non-space character. Password input is hidden, and credentials and the API key are kept in an owner-only file. On reruns, you can enter a new API key to add or replace the configured one, or press Enter to keep the current setting.

```bash
installer/install.sh              # Linux/macOS; optional argument: install directory
installer\install.ps1             # Windows PowerShell; also prompts for the PostgreSQL admin password
~/.parcel-tracker/start.sh        # start the backend (Windows: start.ps1)
```

Linux/macOS overrides: `PARCEL_PG_ADMIN`, `PARCEL_PG_HOST`, `PARCEL_DB_NAME`, `PARCEL_DB_USER`.

**Browser setup (optional):** For a new native installation on Linux, macOS or Windows, install Python 3, JDK 17+ and Maven, then run `python3 installer/setup.py` (Windows: `py -3 installer\setup.py`). PostgreSQL 16+ must be running unless you select the Ubuntu/Debian installation option below. Open the private link printed in the terminal if the browser does not open automatically. The local-only wizard validates the settings, builds the backend, creates a new database and role, and starts the app. PostgreSQL administrator login must work non-interactively using the provided password, peer authentication, or an existing PostgreSQL password file; the wizard cannot prompt for `sudo`. Port 8080 must be free. Remote PostgreSQL connections require certificate and hostname verification (`sslmode=verify-full`); install the PostgreSQL CA certificate for both `psql` and the JDBC driver before setup.

On Ubuntu/Debian, the wizard can alternatively install PostgreSQL 16 from the configured apt repositories and set a new `postgres` administrator password. Run `sudo -v` in the same terminal immediately before launching the wizard, choose **Install PostgreSQL 16**, and provide the new administrator password. This requires an available `postgresql-16` package, internet access and port 5432. The wizard refuses to alter an existing PostgreSQL installation or data directory. If package installation or password setup fails, inspect the system before retrying; partially installed packages or a cluster are not removed automatically. Windows and macOS still require PostgreSQL to be installed separately.

The wizard stops after a successful start and does not install its web page or server. It keeps the jar, `run-installed.py`, private `config.json` and `backend.log` in the install directory. Restart later with `python3 <install-directory>/run-installed.py` (Windows: `py -3 <install-directory>\run-installed.py`). Protect and back up the configuration; it contains passwords and any API key. Existing directories, databases and roles are never overwritten. If provisioning or startup fails, the install directory and any created database resources remain for diagnosis; inspect them before retrying with new names. The Maven build also leaves its normal `backend/target` output in the source checkout.

Open [http://localhost:8080](http://localhost:8080) and use **Create account** for the customer portal, or sign in with the admin account for the admin portal. Keep the backend and PostgreSQL running while using the site.

From the dispatch workspace, an administrator or dispatcher can select **New ad hoc delivery** to build a parcel from item tiles, adjust its dimensions and weight, calculate a driving route and estimate, and select a provisioned courier. The parcel is created and assigned in one request, appears in the dispatch queue and is offered to the courier for acceptance. Ad hoc parcels are not linked to a customer account. This creates a parcel, not a separate scheduled pickup request.

Administrators can choose driving-route per-kilometre pricing or configure fixed distance charges for straight-line pickup-to-delivery bands. Radius estimates use geocoded pickup and delivery addresses; the last band applies to all longer trips. Base, weight and same-day charges continue to apply.

## Stripe test checkout

**Test installations only:** customer bookings require Stripe test checkout and cannot be made until an administrator enables it. No real money is collected. Do not use this mode for actual customers or deliveries. Live Stripe payments, refunds, invoices and tax invoices are not implemented. Ad hoc dispatch bookings remain simulated. Approved credit accounts cannot currently bypass checkout.

1. Create a separate local test database and configure the application as described above, including the TomTom key. Install and log in to the [Stripe CLI](https://docs.stripe.com/stripe-cli).
2. In a separate terminal run `stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to localhost:8080/api/payments/stripe/webhook`. Keep it running and copy its `whsec_` signing secret; this is specific to the CLI listener and can change when restarted.
3. Before starting the backend, set `STRIPE_TEST_SECRET_KEY` to your Stripe test secret key (`sk_test_` or a suitably restricted `rk_test_`), `STRIPE_TEST_WEBHOOK_SECRET` to the CLI signing secret, `PARCEL_PUBLIC_ORIGIN` to `http://localhost:8080` (no trailing slash), and `PARCEL_PAYMENT_TEST_ENVIRONMENT=true`. Set secrets privately in your shell or secret manager, not in source control or chat. Restart the backend when the CLI signing secret changes. For a remote test installation, the origin must be HTTPS and the webhook must be configured in Stripe for that test endpoint.
4. Sign in as an administrator, open **Admin settings → System & Comms → Stripe test gateway**, select **Test Stripe connection**, enable the gateway and save. The connection test verifies the API credential only; it does not verify webhook delivery. To disable new checkouts, clear the checkbox and save; already-created sessions can still complete.
5. Sign in as a customer and create a fictional booking. Stripe displays the final AUD price, with GST assumed to be included in the configured rates. Use a [Stripe test card](https://docs.stripe.com/testing) on the Stripe-hosted page; never enter a real card. The booking stays `PAYMENT_PENDING` and is excluded from dispatch until a verified paid test session is received. On successful confirmation it becomes `CREATED` and appears unassigned in dispatch; the coverage-area automatic courier assignment is not applied. The booking-clock service target starts on confirmation.

The backend recalculates the route and price instead of trusting browser-supplied distances. A verified Stripe webhook is the primary confirmation path; an owner can also select **Continue test payment** to reconcile an already-paid session. If the session ID was never recorded, the application will not attempt to create or recover it after 23 hours. An expired session must be replaced with a new booking. Inspect the Stripe test dashboard and webhook logs before replacing a booking if payment status is uncertain, to avoid duplicate test payments. The customer return page is not proof of payment. Test receipts are not tax invoices, and the app does not calculate or separately record a GST component.

## Backhaul planning
The browser backhaul workspace (`/backhaul.html`) supports customer or dispatcher freight postings, dispatcher truck profiles and lane rate floors, return-load offers/counters, and courier-submitted fatigue availability. Delivered parcels with active truck profiles are turned into empty legs by a scheduled scan. Offer checks compare load mass/dimensions with the registered truck envelope, enforce the configured rate floor and delivery window, and block matching when the latest Standard Hours availability report is missing, stale, or insufficient. Compliance check outcomes and their input facts are append-only in PostgreSQL. The mobile courier app is not yet connected to the backhaul endpoints.

This is operational decision support, not a certification of CoR or NHVAS compliance. Driver hours and work-diary references are self-reported and are not integrated with an approved EWD. The fatigue gate checks reported available work time against the configured Standard Hours ceilings (12 hours/24 hours and 72 hours/7 days) and the driver's reported next-rest limit; it does not calculate all rolling work/rest windows or mandatory rest breaks. The recorded route-access reference is not independently verified, and this feature does not calculate an NHVR-approved heavy-vehicle route or test bridge/road restrictions, permits, loaded vehicle dimensions, mass distribution, axle groups or load restraint. Independently validate the route and operating plan using the [NHVR work/rest hours](https://www.nhvr.gov.au/safety-accreditation-compliance/fatigue-management/work-and-rest-hours), [Chain of Responsibility](https://www.nhvr.gov.au/safety-accreditation-compliance/chain-of-responsibility) and applicable state requirements before dispatch. Shipper declarations do not transfer or discharge any party's duties.

**Credit applications:** In the admin area, open **Credit applications** and enter an existing customer's account email to create a link. Copy and share it securely; it is displayed only once, expires after seven days and can only be used by that signed-in customer. Creating a replacement invalidates the previous link. The customer supplies business name, contact details and a requested limit; an administrator must approve or reject it. Administrators may revoke an approval and invite the customer again. Approval and revocation events record the actor and time in `credit_account_events`; submitted applications retain their review history in `credit_applications`.

Dispatch displays the linked customer's **current** approved-credit status separately from the booking's payment option. An unlinked ad hoc delivery has no customer classification. No approved credit does not establish that an account is cash/card. The requested limit is not an approved limit: there is no credit-limit enforcement, invoicing, live payment processing or credit assessment.

Use HTTPS outside localhost and protect the database and backups, including encryption at rest and restricted access. Customer account email addresses are not verified; independently confirm account ownership before inviting or approving a customer. Application details are stored in PostgreSQL and accessible to administrators; dispatchers see only the classification. Invitation tokens are random, stored only as hashes, and removed on submission or replacement. Do not collect card or bank details in the application. Review your retention and privacy obligations before production use.

## REST API
| Method | Path | Description |
|---|---|---|
| POST | `/api/parcels` | Create parcel (admin only; customer calls are rejected) |
| POST | `/api/payments/bookings` | Create a pending Stripe test booking (customer only; server recalculates route and price) |
| POST | `/api/payments/bookings/{id}/checkout` | Start, resume or reconcile the owner's test checkout |
| POST | `/api/payments/stripe/webhook` | Stripe-signed test webhook (no CSRF token; signature required) |
| GET, PUT | `/api/admin/payment-gateway` | Read or enable/disable Stripe test checkout (admin only) |
| POST | `/api/admin/payment-gateway/test` | Test Stripe API credentials (admin only) |
| POST | `/api/booking-route` | Calculate a TomTom driving route from `{origin, destination}` (public, rate-limited) |
| POST | `/api/parcels/adhoc` | Create a parcel and assign a provisioned courier (admin or dispatcher) |
| GET | `/api/parcels` | List parcels (admin or dispatcher) |
| GET | `/api/parcels/mine` | List the authenticated customer's parcels |
| GET | `/api/parcels/{id}` | Parcel details (owner, admin or dispatcher) |
| PUT | `/api/parcels/{id}` | Update parcel (admin or dispatcher) |
| DELETE | `/api/parcels/{id}` | Delete parcel (admin authentication required) |
| POST | `/api/parcels/{id}/location` | Add GPS fix `{latitude, longitude, timestamp?}` (admin authentication required) |
| POST | `/api/backhaul/loads` | Post a backhaul load and record shipper CoR declarations |
| GET | `/api/backhaul/loads/mine`, `/api/backhaul/offers/mine` | List the authenticated shipper's loads and offers |
| GET | `/api/backhaul/loads`, `/api/backhaul/empty-legs`, `/api/backhaul/offers` | List open loads, available empty legs and active offers (admin or dispatcher) |
| PUT | `/api/backhaul/trucks/{courierId}`, `/api/backhaul/rate-floors` | Save a truck profile or lane minimum rate (admin or dispatcher) |
| POST | `/api/backhaul/fatigue` | Record the authenticated courier's Standard Hours availability and work-diary reference |
| POST | `/api/backhaul/offers` | Run server-side matching checks and create or block an offer (admin or dispatcher) |
| POST | `/api/backhaul/offers/{id}/decision`, `/api/backhaul/offers/{id}/counter-decision` | Accept/decline/counter a shipper offer or respond to a counteroffer |
| GET | `/api/backhaul/loads/{id}/checks` | Read append-only compliance check history (admin or dispatcher) |
| GET | `/api/parcels/{id}/history` | Location history (owner, admin or dispatcher) |
| PUT | `/api/parcels/{id}/courier` | Assign a provisioned courier with `{courierId}` (admin or dispatcher) |
| GET | `/api/dispatch/couriers` | List courier IDs for dispatch (admin or dispatcher) |
| GET, POST | `/api/admin/dispatchers` | List or create dispatcher accounts (admin only) |
| POST | `/api/admin/credit/invitations` | Create a single-use credit application invitation for an existing customer (admin only) |
| GET | `/api/admin/credit/applications`, `/api/admin/credit/accounts` | List credit applications or approved customer emails (admin only) |
| POST | `/api/admin/credit/applications/{id}/review`, `/api/admin/credit/accounts/revoke` | Approve/reject an application or revoke an approved classification (admin only) |
| POST | `/api/credit/applications` | Submit an invitation and application for the authenticated customer |
| GET | `/api/dispatch/parcels/{id}/account-type` | Read a linked customer's current credit classification (admin or dispatcher) |
| GET, PUT | `/api/admin/service-area` | Read or change the Melbourne metro delivery restriction (admin only) |
| GET, PUT, DELETE | `/api/admin/smtp` | Read or change SMTP settings, or revert to deployment settings (admin only; password remains a deployment secret) |
| PUT, DELETE | `/api/admin/dispatchers/{username}/password`, `/api/admin/dispatchers/{username}` | Reset password or revoke dispatcher account (admin only) |
| GET | `/api/admin/me` | Verify admin credentials |
| GET | `/api/couriers/{courierId}/deliveries` | List that courier's active assigned deliveries |
| POST | `/api/couriers/{courierId}/route` | Suggest an approximate deadline-aware pickup and delivery order from `{latitude, longitude}` (own account) |
| GET | `/api/couriers/{courierId}/push-key` | Get the browser push public key (own courier account) |
| POST | `/api/couriers/{courierId}/push-subscription`, `/api/couriers/{courierId}/push-unsubscribe` | Register or remove this browser's push subscription (own courier account) |
| POST | `/api/admin/couriers/{courierId}/push-message` | Send `{message}` to a courier's subscribed browsers (admin only) |
| PUT | `/api/couriers/{courierId}/deliveries/{parcelId}/decision` | Accept/reject a new assigned request with `{accepted}` |
| PUT | `/api/couriers/{courierId}/deliveries/{parcelId}/status` | Advance status with `{status}` |
| POST | `/api/couriers/{courierId}/deliveries/{parcelId}/location` | Publish an assigned parcel GPS fix `{latitude, longitude, timestamp?}` |
| POST | `/api/couriers/{courierId}/deliveries/{parcelId}/proof` | Save delivery proof and complete an out-for-delivery parcel |
| POST | `/api/pickups` | Request a pickup (201 with the created pickup, status `REQUESTED`; 400 with `{error, errors: {field: message}}` on validation failure) |
| GET | `/api/pickups/{id}` | Pickup details (owner or admin authentication required) |
| POST | `/api/auth/register` | Create a customer account `{name, email, password}` (201; 409 if the email is taken) |
| POST | `/api/auth/password-reset` | Request a customer password reset `{email}` (always returns the same accepted message when enabled) |
| POST | `/api/auth/password-reset/confirm` | Set a new password `{token, password}` using an unexpired reset link |
| GET | `/api/auth/me` | Verify Basic credentials; returns `{username, name, role}` |
| GET | `/api/csrf` | Obtain a CSRF request token; send it in `X-XSRF-TOKEN` for POST/PUT/DELETE requests |

Courier status transitions are `CREATED → ACCEPTED → PICKED_UP → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED`; `FAILED` can be set from any active step. Existing `CREATED → PICKED_UP` assignments remain supported. A rejected request is unassigned and returns to the available `CREATED` pool. Completing delivery requires at least one signature, barcode or photo proof. Invalid transitions return 400 and a courier can only update parcels assigned to that courier ID. Courier endpoints require HTTP Basic authentication and only allow the authenticated courier to use their own courier ID. State-changing API requests require the CSRF token from `GET /api/csrf`, except the Stripe webhook, which requires a valid Stripe signature; the mobile client obtains and sends CSRF automatically. Courier passwords are BCrypt-hashed in PostgreSQL. The bootstrap courier account is created from `PARCEL_BOOTSTRAP_COURIER_ID` and `PARCEL_BOOTSTRAP_PASSWORD` environment variables at startup, and its password is reset to the configured value if it differs (restart the backend after changing it); use a password of at least 12 characters and provision subsequent accounts through a trusted operator. Admin credentials are configured with `PARCEL_ADMIN_USERNAME` and `PARCEL_ADMIN_PASSWORD`; both must be set, and the password must contain at least 12 characters. The browser dispatch workspace accepts admins and dispatchers. Credentials are checked using BCrypt and API requests use HTTP Basic authentication. Customer test bookings and pickup requests require customer authentication, and new customer records are linked to the authenticated account. Customers can access only their own parcels and pickups. Admins and dispatchers can list and update dispatchable parcels and assign couriers; deletion and direct location updates remain admin-only. Customer parcel creation discards client-supplied tracking numbers, status, courier, location and proof-of-delivery state. The WebSocket feed requires authentication; the `all` channel is available to admins and dispatchers, while parcel subscriptions also allow the owner or assigned courier. Browser portals poll for updates rather than subscribing to an unscoped live feed. Deploy behind HTTPS: Basic credentials are sent with each request. Parcel records and courier assignment data are stored in PostgreSQL.

WebSocket `/ws/tracking/{parcelId}` pushes `{parcelId, trackingNumber, status, location}` on location updates and status changes (the location is `null` for a status-only event). Connections require HTTP Basic authentication; `all` is available to admins and dispatchers, while per-parcel subscriptions also allow the owner or assigned courier.

## Browser customer and admin portals
The Spring Boot backend serves the website from `backend/src/main/resources/static/`; no separate frontend build or server is required. The site is split into separate pages that share `common.js`:

| Page | Audience | Purpose |
|------|----------|---------|
| `/` | Everyone | Landing page with an account-free parcel quote calculator, plus links to sign in or register |
| `/login.html` | Everyone | Sign in (customers and admins) or create a customer account; signed-in users are routed to their portal |
| `/customer.html` | Customers | Parcel builder, test checkout, order tracking, test receipt and support request |
| `/courier.html` | Couriers | Assigned deliveries, delivery actions and browser notification opt-in |
| `/book.html` | Customers | Redirects to the customer portal |
| `/admin.html` | Admins | Configure delivery pricing and service levels, and manage dispatcher accounts |
| `/dispatch.html` | Admins and dispatchers | Parcel queue, fleet map, assignments, ad hoc deliveries and local support requests |
| `/backhaul.html` | Customers, couriers, admins and dispatchers | Backhaul posting, fatigue availability, truck profiles, rate floors and matching |
| `/admin-settings.html` | Admins | Redirects to the admin area |

Address suggestions are requested from the same-origin `/api/address-suggestions` endpoint and looked up through the TomTom Search API. Configure `TOMTOM_API_KEY` in the backend environment; the API key is never sent to the browser. Suggestions are optional; addresses can always be entered manually.

The homepage quote calculator accepts origin, destination and parcel weight and dimensions, then displays a route-based estimate without creating an account or booking a delivery. Public route lookups are limited to 10 requests per client address per minute. A quote is an estimate only; booking and customer tracking still require a customer account.

**Driving route:** set `TOMTOM_API_KEY` to a TomTom API key with access to the Search and Routing APIs (do not commit it), then restart the backend. In the parcel builder at `/customer.html` or the admin ad hoc delivery page, enter both addresses and select **Calculate driving route** to display the distance, driving time and route. Addresses are sent to TomTom for geocoding and routing; verify the matched route before booking. A successful route lookup is required to book through the parcel builder. The key stays on the server. Customer checkout recalculates the route server-side, so the final test amount may differ from the preview.

**Courier suggested route:** The browser courier page requests location permission and suggests an approximate route for up to nine active deliveries, with pickup before delivery. It prioritizes fewer estimated late deliveries, then distance along TomTom's fastest driving routes, using current travel-time estimates and five minutes at each stop. Pickup-based targets are measured from estimated pickup completion. It recalculates when stops or targets change while the page is open; **Optimize route** recalculates from a fresh location. Times and routes are estimates, not guarantees; the bounded search may not find the best order, and does not consider service priority or provide turn-by-turn navigation. Location and stop addresses are sent to TomTom; Search and Matrix Routing v2 access and browser location permission are required. A calculation can make up to 18 geocoding requests and four matrix requests, each containing up to 100 route pairs. The mobile app does not show this route.

Administrators can update delivery estimate rates from **Admin settings** in the dispatch and ad hoc delivery pages. The saved rates are used for customer previews and newly created parcels; previously saved parcel estimates do not change. Defaults remain a $5 base fee, $1.20 per kilometer, $0.50 per kilogram and a 1.75 same-day multiplier.

In **Admin settings → Fleet & Access**, courier cards show a point-in-time snapshot of active assignments, recorded payload and overdue targets alongside editable vehicle and capacity limits. Refresh the cards to update the snapshot. Availability is not tracked, and the most recent assigned-parcel GPS timestamp is not necessarily the courier's current location. **View deliveries** opens the dispatch queue filtered to that courier.

Weight charging defaults to actual (dead) weight. Admins can choose cubic weight or the greater of actual and cubic weight for each item. Cubic kilograms are length × width × height in centimetres divided by the configurable divisor (default 5,000 cm³/kg); each item weight is multiplied by its quantity and summed. Booking and ad hoc clients must provide an `items` array of `{weight, length, width, height, quantity}` when cubic or greater-weight pricing is enabled; older requests without item dimensions are rejected instead of silently undercharging. Existing parcel estimates are unchanged.

**On-demand service levels:** General and Express default to delivery targets of 240 and 120 minutes, respectively. Administrators can change these targets and choose whether the clock starts when the booking is created or when the courier marks it picked up. The choice and duration are saved with each new booking, so later settings changes do not change its target. Direct has no time target and has the highest queue priority, followed by Express and General. These options use the standard demo estimate rate. Existing scheduled bookings remain in records; same-day remains available for new bookings.

Dispatch displays an overdue indicator for active deliveries with a passed target; the queue and browser auto-dispatch process on-demand jobs in priority order, and assigned jobs are returned to couriers in that order. Coverage-area assignment and manual assignment can bypass the queue. Targets are not guarantees, and there is no automatic feasibility or courier availability check, dedicated overdue notification, or enforcement of an exclusive direct route. Dispatchers must manage these operationally.

Administrators can open **Website branding** from the admin area to change the business name, colors, font and logo, edit the complete website stylesheet, and upload PNG or JPEG images for use in CSS. Logos are limited to 256 KB and library images to 1 MB, with dimensions up to 4096 × 4096 pixels. Use the image URLs shown in the library as absolute paths in CSS; deleting an image breaks references to it. Changes are stored in PostgreSQL and appear on page refresh. The branding editor uses the built-in stylesheet so it can recover from broken custom CSS; open `/admin-branding.html` directly if site navigation is unusable, and load and save the default CSS. Only trusted administrators should edit CSS: it can load external resources and affect every website visitor. Branding covers the browser site, not the mobile app or browser push notifications.

Administrators can enable **Melbourne metro councils only** in the admin area. The default is unrestricted. When enabled, new customer and ad hoc parcels must have both addresses geocoded by TomTom as street addresses and checked against the 31 metropolitan local government areas in the Victorian Government's [Vicmap Admin LGA service](https://services-ap1.arcgis.com/P744lA0wf4LlBZ84/ArcGIS/rest/services/Vicmap_Admin/FeatureServer/9). Pickup requests and changes to a parcel's delivery address are checked too. The full council areas are included, including their rural portions. Existing deliveries are not changed. Verification requires `TOMTOM_API_KEY` and network access to TomTom and Vicmap; bookings are rejected if verification is unavailable. Address matching depends on TomTom and should be confirmed by the operator. Settings changes are recorded with the administrator and timestamp in `service_area_audit`. Boundary source: State of Victoria, Vicmap Admin, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

**Custom Australian coverage** combines selected whole states and territories, council areas and administrator-drawn polygons. An address inside any selected area is accepted; both pickup and delivery must qualify. Draw polygons by choosing **Draw area**, clicking at least three points on the map, and choosing **Finish area**. Remove individual polygons before saving. Only the Australian mainland and Tasmania are supported for drawn areas. The 2025 [ABS local government area dataset](https://geo.abs.gov.au/arcgis/rest/services/ASGS2025/LGA/MapServer/0) supplies state and council checks; its mesh-block boundaries are statistical approximations, not legal boundaries, and the ABS recommends them for statistical purposes only. Verify operational suitability and border addresses before relying on them. TomTom receives the address and the ABS service receives its coordinates; if required verification fails, the booking is rejected. Drawing uses OpenStreetMap tiles. Custom changes and the complete configuration are recorded in the existing audit table.

The council selector and settings validation use a bundled 2025 catalogue, so they do not depend on the ABS list service being online. Booking checks for selected states or councils still require the live ABS boundary service and fail closed if it is unavailable. The catalogue must be updated alongside any change to the ABS boundary edition. Source: Australian Bureau of Statistics, [ASGS Edition 3 LGA 2025 allocation file](https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026/access-and-downloads/allocation-files/LGA_2025_AUST.xlsx), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), via the [BushfireReadyGPT processed summary](https://github.com/shuxiachai/BushfireReadyGPT/blob/0067f4fcabc0c4eb966d3f37433d159246cae451/data_australia/processed/asgs_allocations/lga_2025_summary.csv). The catalogue selects code, name and state and excludes non-spatial, zero-area entries; it is not endorsed by the ABS.

The browser refreshes an expired CSRF token once when a write is rejected for that reason. If a save reports that the session is not authorized, sign out and sign back in with an administrator account; the browser must allow same-origin cookies.

Customers register with name, email and a password of 12-72 characters (`POST /api/auth/register`); accounts are stored in the `customer_accounts` table with BCrypt hashes and authenticate with HTTP Basic like couriers, dispatchers and admins. `GET /api/auth/me` verifies credentials and returns `{username, name, role}`, where role is `CUSTOMER`, `ADMIN`, `DISPATCHER` or `COURIER`. Admins are configured with `PARCEL_ADMIN_USERNAME`/`PARCEL_ADMIN_PASSWORD` and can create, reset and revoke dispatcher accounts in the admin area. Dispatcher usernames use 3-40 letters, digits, dots, dashes or underscores and are stored lowercase; passwords require at least 12 characters and at most 72 UTF-8 bytes. Dispatchers sign in at the same login page and are routed to their separate workspace; they cannot access pricing or account management APIs. Couriers can sign in on the website or mobile app. The browser keeps the credential in `sessionStorage` (cleared when the tab closes). Each portal page verifies the role and redirects to the right page otherwise.

### Courier browser notifications

Browser push is optional and disabled until the backend is configured with a persistent VAPID key pair and contact subject. Generate a pair once on a trusted machine with Node.js:

```bash
node -e 'const {generateKeyPairSync}=require("crypto"); const k=generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey.export({format:"jwk"}); console.log("Public:",Buffer.concat([Buffer.from([4]),Buffer.from(k.x,"base64url"),Buffer.from(k.y,"base64url")]).toString("base64url")); console.log("Private:",k.d)'
```

Set `PARCEL_PUSH_PUBLIC_KEY` and `PARCEL_PUSH_PRIVATE_KEY` to those values, and `PARCEL_PUSH_SUBJECT` to an operator contact such as `mailto:operator@example.com`; restart the backend. Keep the private key secret and stable across restarts. If rotating the keys, couriers must enable notifications again. The backend needs outbound HTTPS access to browser push services. Supported endpoints are Google FCM, Mozilla and Apple web push.

Couriers sign in to `/courier.html`, choose **Enable notifications**, and grant browser permission. HTTPS is required except on localhost. On iOS/iPadOS, add the website to the Home Screen and open it from there using a supported version of the OS. Admins can send a short message to one courier from **Admin settings**. New assignments and admin/dispatcher changes also trigger a generic notification; notification text can be visible on a lock screen, so avoid sensitive details. Notifications can arrive with the page closed, subject to browser and OS restrictions; providers retain them for up to 24 hours, and delivery is best effort, not guaranteed. The admin response reports provider acceptance, not delivery, and messages are not stored as an inbox. Signing out or choosing **Disable notifications** removes the subscription on that browser. A courier password reset removes all of that courier's server subscriptions; enable them again after signing in. The mobile app does not receive these browser notifications.

Customer password recovery is disabled by default. To enable it, configure an SMTP server and a public HTTPS URL for the reset page before setting `PARCEL_PASSWORD_RESET_ENABLED=true`:

```bash
export SPRING_MAIL_HOST=smtp.example.com
export SPRING_MAIL_PORT=587
export SPRING_MAIL_USERNAME='your-smtp-username'
export SPRING_MAIL_PASSWORD='your-smtp-password'
export SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH=true
export SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE=true
export PARCEL_PASSWORD_RESET_FROM='ParcelPilot <no-reply@example.com>'
export PARCEL_PASSWORD_RESET_URL='https://your-domain.example/forgot-password.html'
export PARCEL_PASSWORD_RESET_ENABLED=true
```

The request endpoint responds identically for existing and unknown accounts. Reset tokens are random, expire after 30 minutes, are stored only as hashes, and can be used once; a one-minute per-account resend cooldown applies. The reset page uses CSRF-protected requests, and reset links must point to the deployed HTTPS origin. Use SMTP credentials from a dedicated mail provider and store them as deployment secrets, not in source control.

Admins can alternatively save the SMTP host, port, username, sender address and TLS mode in **Admin settings**. Saved settings override the deployment mail host configuration for password-reset messages immediately; **Use deployment settings** removes the override. The password is never saved in the database or returned by the API and must still be provided as `SPRING_MAIL_PASSWORD` on every backend instance. Authentication requires TLS or STARTTLS. Password recovery enablement and the reset URL remain deployment settings. Protect admin access and use a dedicated SMTP credential: an administrator can change the destination mail server.

Customer orders are linked to the signed-in customer in the backend and load across browsers; demo support requests and courier ID suggestions still use local storage. Dispatch assignment and parcel-wide listing require admin or dispatcher authentication. Pricing, receipt, and support features are demos. Do not expose this portal or backend to the public internet without production payment/support integrations.

Customers can add, edit and delete saved addresses in their address book and select them for pickup or delivery when booking. Addresses are stored with their account and available across browsers. Administrators and dispatchers can open and manage a customer's address book using the customer's account email; customers cannot access another customer's entries. Saved addresses still require the normal route calculation and service-area checks when booking.

## Mobile Courier App (iOS and Android)
The Expo project in `mobile/` provides courier sign-in, active deliveries, accept/reject and status actions, navigation handoff, foreground GPS updates, barcode/photo/signature proof capture, and an encrypted offline action queue. API credentials and queue encryption keys are stored using the platform secure store. See [mobile/README.md](mobile/README.md) for Expo Go setup, native permissions, TLS configuration, and build guidance.

## Scheduled jobs
Backend jobs live in `com.parceltracker.scheduler`. Each job is idempotent, logs `start`/`end` with candidate, processed and error counts, and isolates per-parcel errors.

| Job | Purpose | Cron key (default) | Other keys (default) |
|---|---|---|---|
| Stale assigned escalation | Parcels still `CREATED` with a courier assigned for longer than the threshold get `escalated_at` set (once); optionally the courier is unassigned for reassignment | `parcel.scheduler.stale-assigned.cron` (`0 */10 * * * *`) | `.threshold` (`PT2H`), `.unassign` (`false`) |
| Courier location inactivity | `PICKED_UP`/`IN_TRANSIT`/`OUT_FOR_DELIVERY` parcels with no location update within the threshold get `location_inactive=true`; cleared when updates resume. Only saved when the flag changes | `parcel.scheduler.location-inactivity.cron` (`0 */5 * * * *`) | `.threshold` (`PT15M`) |
| Delivery auto-close | `DELIVERED` parcels older than the grace period get `finalized_at` set (once); `updated_at` is preserved | `parcel.scheduler.auto-close.cron` (`0 0 * * * *`) | `.grace-period` (`PT24H`) |
| Backhaul empty-leg scan | Recently delivered parcels with an active registered truck profile create one available return leg; legs expire after four hours | `parcel.scheduler.backhaul-empty-leg.delay` (`60000`) | `.enabled` (`true`) |

Existing parcel-job thresholds are ISO-8601 durations. Age is measured from `updated_at`, falling back to `created_at`; parcels with neither are skipped. A parcel is processed when its age is greater than or equal to the threshold. The backhaul scan delay is in milliseconds.

Disable locally with `-Dparcel.scheduler.enabled=false` (all jobs) or `-Dparcel.scheduler.<job>.enabled=false` where `<job>` is `stale-assigned`, `location-inactivity`, `auto-close` or `backhaul-empty-leg`.
