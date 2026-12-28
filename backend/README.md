# LMS backend administration

## Render backend and Vercel frontend

For a native Render web service, set the root directory to `backend`, the build
command to `npm ci`, and the start command to `npm start`. The backend requires
Node.js 22.12.0 or newer. If using a Render Docker service, the backend
`Dockerfile` installs from the lockfile and starts the production server.

For Vercel, set the project root directory to `frontend`, use `npm run build`,
and set the output directory to `dist`. Configure `VITE_API_URL` in the Vercel
Production environment to the Render API URL ending in `/api`; do not rely on
the checked-in local `.env` file. Preview deployments also need this variable
if they should use the deployed API.

In Render, set `CLIENT_URL` to the exact Vercel site origin,
`https://lmsapp-mocha.vercel.app`. To allow
more than one deployed frontend origin or a custom domain, put the
comma-separated origins in `CLIENT_URLS`. Origins must include `https://` and
must not include a path. The backend also allows local Vite origins on ports
5173 and 5174 for development. To use the Render API from a local frontend, add
the local origin(s) to `CLIENT_URLS` as well; for example:
`https://your-project.vercel.app,http://localhost:5173,http://127.0.0.1:5174`.
Redeploy the backend after changing `CLIENT_URL` or `CLIENT_URLS`, and redeploy
the frontend after changing Vercel environment variables.

## Local and online sign-in

The local and online frontends use the same accounts when they send requests to
the same backend API. Set `VITE_API_URL` in `frontend/.env` to the Render API
URL (for example, `https://your-service.onrender.com/api`). Docker Compose uses
that Vite setting too; if it is omitted, the frontend uses the local API at
`http://localhost:5000/api`, whose accounts are separate unless its backend is
configured to use the same database.

For local browser development against Render, add the local frontend origin to
`CLIENT_URLS` on Render, alongside the deployed frontend origin. Keep the local
API and database configuration for testing changes without using online
accounts or data.

## Account roles

- **Student** accounts are available through public registration.
- **Instructor** accounts are assigned by an administrator and can manage their own courses.
- **Sub Admin** (`admin`) accounts can manage courses and student/instructor roles, but cannot assign or manage administrator roles.
- **Super Admin** accounts can assign all roles and manage platform-wide courses.

Public registration cannot create staff or administrator accounts.

## Student email sign-in

Students can sign in either with their password or by requesting a one-time code
sent to their account email. Configure the Brevo API settings described below for
email delivery. The code is valid for up to 10 minutes, and its sign-in
challenge expires after 5 minutes. If a student has enabled email as a second
factor, this email code satisfies that check; other enabled factors, such as an
authenticator app, are still required. Instructor and administrator accounts
continue to require their password and existing two-factor setup or verification.
If an email code is lost or expires, request another; new codes are sent no more
than once per minute.

## Create the first Super Admin

Set these values in `backend/.env` before running the bootstrap command:

```text
SUPER_ADMIN_NAME=Platform Owner
SUPER_ADMIN_EMAIL=owner@example.com
SUPER_ADMIN_PASSWORD=use-a-unique-password-of-at-least-12-characters
SUPER_ADMIN_PHONE=+254700000000
```

Then run:

```powershell
cd C:\LMSApp\backend
npm run bootstrap:super-admin
```

The command creates the initial account only when no Super Admin exists. It will not promote an existing account or print the password. If the account you want to promote already exists, bootstrap a different unused email first, then promote that account from the console. Keep `.env` private and remove the bootstrap credentials after setup.

After signing in, use the Admin console to promote existing accounts to instructor, admin, or Super Admin roles. Only a Super Admin can assign or manage administrator roles. The last active Super Admin cannot be demoted, suspended, or deleted.

To recover the existing Super Admin when the password is unavailable, first
verify that the new email address is controlled by you. Set
`SUPER_ADMIN_CURRENT_EMAIL`, `SUPER_ADMIN_NEW_EMAIL`, and
`SUPER_ADMIN_NEW_PASSWORD` as temporary environment variables for the Render
service, then run `node scripts/recoverSuperAdmin.js` from the backend service's
Shell. The script updates only the matching Super Admin, refuses to use an
email already assigned to another account, and leaves two-factor settings
unchanged. The new password must be at least 12 characters and no more than 72
UTF-8 bytes. Remove all three temporary variables after it succeeds.

### Recover the only Super Admin's authenticator

The Admin console cannot reset the signed-in Super Admin's own 2FA. If the
Super Admin still knows their password and can access the account email, sign
in normally. On an authenticator-only challenge, choose **Send recovery code to
account email**, enter the emailed code, then scan the new authenticator QR and
verify its current six-digit code. This recovery clears the old 2FA methods and
requires fresh enrollment; it does not let the account sign in without 2FA.
Email recovery requires Brevo to be configured and the account email mailbox to
be accessible.

If Brevo is unavailable or the Super Admin cannot access the account email,
recover the account's 2FA out-of-band using the local script. It resets factors
only for the specified active Super Admin; it does not change the password or
email.

1. Make sure the recovery script and package command are in your local
   checkout. If they are not present, update the checkout before continuing.
2. Obtain the **production** `MONGO_URI` from the Render service's Environment
   settings or the database provider. Do not use a local MongoDB URI from
   `backend/.env`; that would reset only the local database. Never put the URI
   directly into a command, source file, or chat.
3. If the database restricts network access, temporarily allow your computer's
   current IP address only. Do not allow access from all IP addresses.
4. Open **Command Prompt** and run these commands. Enter the production URI
   only when prompted. Command Prompt displays what you type, so do this
   privately and do not share a screenshot. The URI is not part of the command
   history, and the final commands clear the temporary variables.

   ```cmd
   cd /d C:\LMSApp\backend
   set /p "MONGO_URI=Paste production MongoDB URI: "
   set /p "SUPER_ADMIN_CURRENT_EMAIL=Your existing Super Admin email: "
   set "RESET_SUPER_ADMIN_2FA=YES"
   npm.cmd run recover:super-admin-2fa
   set "MONGO_URI="
   set "SUPER_ADMIN_CURRENT_EMAIL="
   set "RESET_SUPER_ADMIN_2FA="
   ```

   If the script says the URI is missing or invalid, stop; do not retry with
   the local `.env` URI. The script refuses localhost MongoDB connections.
5. Confirm the command reports that 2FA was reset. Sign in to the production
   app with your existing email and password, then scan the new authenticator
   QR code and enter its current six-digit code to complete setup.
6. Remove your computer's temporary database IP allow-list entry if you added
   one. Do not run the recovery script again after successful enrollment.

This procedure requires access to the production database. Do not run it for
an account you do not own or administer. If you also lost the account password,
use the separate Super Admin credential recovery procedure above first.

## Super Admin console

The console provides:

- Platform summaries and account counts by role.
- User search and role/status filters, individual or bulk role assignment, and reversible account suspension.
- Course search, editing, publishing/archiving, and permanent deletion.
- Enrollment creation, search, progress review, and removal.
- Searchable audit history for administrator changes.
- Application-wide and per-account primary, background, and text colors, plus the application logo.

Suspended users cannot sign in or use existing sessions. Reactivating an account restores access.

Permanent deletion is guarded:

- A student deletion also removes that student's enrollments and progress.
- An instructor account with owned courses cannot be deleted until those courses are reassigned or removed.
- Deleting a course removes its enrollments, progress, workspace records, and uploaded workspace files. Archiving hides it from the public catalog, prevents new enrollments, and temporarily disables existing learner access. Republishing restores access for eligible paid enrollments; subscription expiry still applies.
- The last active Super Admin is protected from role removal, suspension, or deletion.

## Application appearance and sample courses

Only a Super Admin can change the application-wide appearance or set individual
account color overrides. Clearing an account override makes it inherit the
application appearance. Logo uploads and appearance settings are saved in the
Render backend database; Vercel serves the frontend and does not store or seed
course records.

Instructors can edit their own courses; Admins and Super Admins can reach every
course, including archived courses, from course management and edit its lessons.
Course covers and optional book/resource cover photos
accept JPG, PNG, or WEBP uploads up to 5 MB. New cover images and PDF learning
files are stored in MongoDB so they remain available after Render restarts or
deploys; Vercel uses the configured backend API to upload and serve them.

## Seed requested learning accounts

The account workspace seed adds sample courses and related learning/school
records for `rehabsadik31@gmail.com`, `kumeabdu08@gmail.com`, and
`kumeabdu080@gmail.com`. All three accounts must already exist. The instructor
and student accounts must already have their requested roles; the third
account's existing role is preserved and determines which seeded workspace
records it receives. The script never creates accounts, changes roles, or
resets passwords.

The seed is idempotent and uses reserved seed keys. Review it against a local or
staging database before using it with production data. Set
`SEED_ACCOUNT_WORKSPACE_DATA=true` in the backend environment, verify that
`MONGO_URI` points to the intended database, then run:

```powershell
cd C:\LMSApp\backend
npm run seed:account-workspaces
```

The sample data includes instructor-owned Mathematics and Solar Energy courses,
assignments, discussions, schedule events, resources, announcements, grading
examples, school timetable/attendance/fee/result/report records, and a
spreadsheet workbook for each account.

## AI live-record context

Super Admins can enable **AI tools → Allow AI to use a bounded, read-only
snapshot of live LMS records** for an instructor or Sub Admin role, or grant it
to an individual account in the Permissions panel. It is off by default and
cannot be enabled by delegated AI-access managers. A permitted user must also
turn on **Use live LMS records for this request** in AI settings before any
record snapshot is sent to the selected AI provider. The snapshot is capped,
role-scoped, contains no account email or phone fields, and cannot perform
updates; AI responses remain suggestions only.

The four sample course definitions are versioned in `backend/scripts/seed.js`.
After Render deploys a pushed commit, the production backend automatically runs
the idempotent seed after connecting to MongoDB; no Render Shell command is
needed. Each startup adds missing sample courses under the earliest active
Super Admin account and only reassigns matching legacy samples still owned by
the old demo instructors (or with no owner). It never overwrites existing course
details or changes courses owned by other accounts, and it does not create demo
users or passwords. Once the samples are present and attributed correctly,
later starts make no course changes. An active Super Admin must exist when the
backend starts; otherwise it logs the seeding error and continues serving the
API.

### Demo login accounts

The optional demo-account seed creates one student, instructor, Sub Admin, and
Super Admin, with role-specific profiles and a school class linking the demo
student to the demo instructor. Existing accounts are preserved; an email
already assigned to a different role stops the seed rather than changing it.
The script does not use built-in passwords and is not run during deployment.

On an intentional demo database only, set `SEED_DEMO_ACCOUNTS=true` and provide
all four password variables in the private backend environment:
`DEMO_STUDENT_PASSWORD`, `DEMO_INSTRUCTOR_PASSWORD`,
`DEMO_SUBADMIN_PASSWORD`, and `DEMO_SUPERADMIN_PASSWORD` (each at least 12
characters). Optional `DEMO_STUDENT_EMAIL`, `DEMO_INSTRUCTOR_EMAIL`,
`DEMO_SUBADMIN_EMAIL`, and `DEMO_SUPERADMIN_EMAIL` values override reserved
`example.test` defaults. Then run:

```powershell
cd C:\LMSApp\backend
npm run seed:demo-accounts
```

The seed is idempotent and only creates the linked school class or student
record when missing. Staff demo accounts are marked to require two-factor
setup at their first login.

### High-school school records and LMS content

The high-school dataset is a separate, manual seed. It creates Forms 1-4 with
30 school-register student records per form, weekly timetables, attendance,
results, fee-ledger entries, and original secondary-subject course materials
with assignments, events, resources, discussions, and announcements. It does
not create student login accounts or payment-gateway transactions. Staff-owned
records are attributed to existing active staff accounts.

Run it only after confirming that `backend/.env` points to the intended
database and that you have a current backup:

```powershell
cd C:\LMSApp\backend
npm run seed:school
```

This command is not run automatically during deployment. Its keyed upserts are
safe to repeat and it does not overwrite existing user-owned course content.
After the new high-school records are written, it removes old `isDemo` classes
named `Demo Grade 1` through `Demo Grade 3` only when their associated students
and records are also clearly marked as seed data and no student login is linked.

## Account profiles

Student registration collects first name, last name, email, phone number, and
password confirmation. Students may also add optional academic, personal, and
guardian/emergency-contact details. Each signed-in account can edit common
contact information and the fields for its current role from **Profile**.
Staff accounts continue to be assigned by administrators; this does not add
public staff registration or change the existing role permissions.

Profile photos are optional for every role. JPG, PNG, and WEBP uploads are
limited to 5 MB and stored under `backend/uploads/profile`; accounts without a
photo display their initials. Back up this directory with the database and
configure persistent storage if the backend is deployed on replaceable or
multiple server instances. Existing profile details are not required to be
backfilled, so current accounts can update them over time.

LMS course assignments and enrollments remain in their existing course and
enrollment records rather than being duplicated in profile fields. Super Admin
recovery contacts are profile information only; 2FA recovery remains the
audited Super Admin reset flow.

## Google sign-in

Create a Google OAuth client ID for a Web application and add the app's frontend
origins to its authorized JavaScript origins. Set the same client ID as
`GOOGLE_CLIENT_ID` in `backend/.env` and `VITE_GOOGLE_CLIENT_ID` in
`frontend/.env`. Restart the backend and rebuild/restart the frontend after
changing these values. Google sign-in creates student accounts only; existing
accounts retain their assigned role and two-factor requirements.

## Course workspace

The signed-in **Workspace** menu provides Assignments, Group discussion,
Schedule, Grades, Resources, and Change password. Students can use these course
areas only when enrolled with active access. Students can update their own
submissions before the due date and grading, and edit or delete their own
discussion posts. Instructors can manage all workspace content in courses they
own. Admins and Super Admins can manage it across courses. Every user can change
only their own password after confirming the current password.

Assignment submissions and course resources support common PDF, Office/OpenDocument,
text, image, and video formats up to 10 MB per file. Course resources can be
uploaded as multiple files or from a selected folder (up to 20 files per upload);
folder paths are retained with each resource for organization.
New files are stored as private MongoDB assets and downloaded only through
authenticated, course-access-checked API routes. Existing files in
`backend/private-learning-files` remain readable for local compatibility; back
up that directory before replacing an older deployment that still relies on
those files.

## School class timetable

The School Management **Timetable** tab stores recurring weekly class periods.
Students can view only the timetable for their linked class. Instructors can
view and manage only classes assigned to them; Admins and Super Admins can
manage all classes. These boundaries are enforced by backend permissions and
class ownership checks, not only by the interface. A class cannot be deleted
while students or timetable periods still refer to it. Overlapping periods in
the same class are rejected.

Students can also create a private weekly study planner in the same tab. They
can view, edit, or delete only their own personal entries; these never modify
the official class timetable. Personal periods cannot overlap for that student,
and the endpoints are restricted to the student role with separate read/manage
permissions.

Kimbi's **Timetable draft** task is available to instructors and administrators.
It produces an editable suggestion only; staff must review and enter approved
periods in the School Management timetable. Students may ask the learning
assistant for study suggestions, then add appropriate periods to their personal
planner. Students cannot create or change official class timetables.

## Two-factor authentication

Instructor, Admin/Sub Admin, and Super Admin accounts must enroll in at least
one second factor at sign-in. Students can optionally enable an authenticator
app (TOTP) or email verification in **Security**. Non-student accounts can enable
both methods and must keep at least one active. Email is offered at sign-in only
after it has been enabled and verified for that account. The sole-Super-Admin
authenticator recovery flow is an exception: after password verification, it
can send an email code to reset a lost authenticator and force fresh enrollment.
Authenticator setup secrets are encrypted at rest; email codes expire after
10 minutes and have limited attempts.

Set `TWO_FACTOR_ENCRYPTION_KEY` to a private, base64-encoded 32-byte random key
in `backend/.env`. Generate one locally with:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64') + '\n')"
```

Keep this key backed up securely. Losing it makes stored authenticator secrets
unreadable; do not commit it or share it. Email verification uses Brevo's
transactional email API and requires `BREVO_SENDER_EMAIL` (a verified sender
address) and `BREVO_API_KEY` in `backend/.env`. No SMTP variables are required.
Email-based setup, sign-in, and recovery report an error until Brevo is
configured. Authenticator-app verification works without Brevo.

Authenticator codes refresh about every 30 seconds; if a code expires, enter
the current code from the authenticator app. The five-minute sign-in challenge
expiry does not mean you need to scan a QR code again. The QR code is for setup
only. If the authenticator entry itself was deleted and no other enabled
verification method is available, a Super Admin can use **Reset 2FA** for the
account in the Admin console. The user must then sign in and enroll a new
authenticator. To reduce lockouts, users can also enable email verification in
**Security** as an alternative factor. A sole Super Admin who has lost their
authenticator can use the email recovery steps above if they still know their
password, can access the account email, and Brevo is configured. Otherwise use
the out-of-band recovery procedure above. Do not manually change authentication
fields in the database.

A Super Admin can use **Reset 2FA** on another account in the user list. This
clears that account's factors and pending codes, records an audit event, and
requires enrollment again at the next sign-in. It does not bypass verification
or reset the Super Admin's own factors.

## AI learning tools

The AI Studio is available to every signed-in role, with role-specific features:

- Students can ask questions about courses they can access, create practice quizzes,
  summarize lessons, and get recommendations from the published catalog.
- Instructors can draft course material using their own courses as context and
  request timetable drafts. Generated drafts are not saved or published
  automatically.
- Sub Admins get guidance for student/instructor administration and authorized
  workflows; Sub Admins and Super Admins can request timetable drafts.
  Super Admins also get platform-level guidance.
- Administrator assistants receive only the prompt; they cannot inspect live LMS
  records or perform actions.

The backend verifies authentication and role for each AI request, checks student
course access and instructor course ownership, and keeps each conversation private
to its owner and role. UI restrictions are not used as the authorization boundary.
Kimbi matches the tone of the request, keeps greetings conversational, and offers
only relevant optional suggestions.

Configure one or more provider credentials in `backend/.env`; credentials stay on
the server and are never sent to the browser:

- `GEMINI_API_KEY` enables Kimbi, powered by Google's Gemini API
  (the default). `GEMINI_MODEL` optionally overrides the default model
  (`gemini-3.5-flash-lite`).
- `ANTHROPIC_API_KEY` enables Claude. `CLAUDE_MODEL` optionally overrides the
  default model (`claude-sonnet-5-5`).

Restart the backend after changing provider configuration. The provider selector
shows which providers are configured. AI requests are authenticated and rate
limited. Course content sent to a provider is limited to the requested AI operation;
do not put sensitive personal information in course material or prompts.

Conversations are private to the account and role that created them, remain saved
until deleted by their owner, and can be resumed from AI Studio. Owners can pin,
rename, archive, restore, or delete their conversations; copied links still
require an authenticated owner session. Administrators
can search the learner directory and review each learner's conversations in
read-only mode; instructor histories are not included in administrator review.
Conversation and message history is paginated.

Kimbi's AI Studio supports text extraction from TXT, Markdown, CSV, DOCX, and
XLSX attachments (up to three files, 20 MB per file, 40,000 extracted
characters per file, and 60,000 total). Pasted requests can contain up to
20,000 characters. Extraction happens in the browser; the extracted text is
sent to the selected provider over the configured API connection, while only
filenames are retained in chat history. Pasted and uploaded text is handled as
untrusted reference content and is never executed by the app. Clipboard, share,
microphone, and read-aloud controls require browser support and may require
permissions; use the HTTPS Vercel deployment for those secure-context features.
Voice conversation submits each recognized turn after a pause and reads the
assistant response aloud; use its toggle to stop listening and speech playback.

The backend requires Node.js 22.12 or newer for the provider SDKs.

## M-PESA course payments

The Super Admin can configure each course as free, a one-time KES purchase with
lifetime access, or a KES subscription with an administrator-selected term in
days. Students can pay with a Daraja STK Push or a Paybill account reference.
Subscription renewals are manual; a confirmed renewal extends from the later of
the current expiry or the new payment date. Access is granted only after a
successful M-PESA callback, never from a browser redirect or a learner-entered
receipt. Students can select multiple paid courses in the course catalog and
pay for them in one transaction. Each payment records its exact course items
and total; a successful callback grants access only to those courses for that
student. The payment request expires after five minutes without confirmation;
the checkout reports that payment was not received and allows the student to
start a new request. The checkout reports confirmation and the number of
courses unlocked.

For sandbox testing, create a Daraja sandbox app with the M-PESA Express and C2B
APIs enabled. Set these values in `backend/.env` (never commit or share the
credentials):

- `MPESA_ENV=sandbox`
- `MPESA_CONSUMER_KEY` and `MPESA_CONSUMER_SECRET`
- `MPESA_STK_SHORTCODE` (sandbox test default: `174379`) and
  `MPESA_C2B_SHORTCODE` (sandbox test default: `600000`). The sandbox defaults
  are used when these are blank; production should set the shortcodes assigned
  to the merchant account.
- `MPESA_PASSKEY` for STK Push
- `MPESA_CALLBACK_BASE_URL` as a publicly reachable HTTPS backend origin
- `MPESA_CALLBACK_TOKEN` as a private random value of at least 32 characters

The C2B callback validates the shortcode, pending account reference, and exact
KES amount before accepting the Paybill payment. Register the callback URLs
against the shortcode after exposing the HTTPS backend:

```powershell
cd C:\LMSApp\backend
npm run mpesa:register-c2b
```

Both callback routes and STK Push require the backend to be publicly reachable
over HTTPS. Use a secure HTTPS tunnel for local sandbox testing. Do not use
production credentials until the sandbox flow has been tested and the merchant
account is approved. M-PESA callback tokens are redacted from development logs.
