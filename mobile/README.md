# LMSApp Mobile

The native app is a separate Expo + React Native + TypeScript client. It uses
the existing LMS API and does not introduce a new backend or database.

## Configure the API

The mobile client reads `EXPO_PUBLIC_API_URL`. Set it to the backend API base
URL ending in `/api`; use the same backend URL as the web client's `VITE_API_URL`
when both clients should use the same LMS account and data. Do not use
`localhost` on a physical phone; use the development computer's LAN address
instead. Expo public variables are bundled into the app and must never contain
secrets.

For a new checkout, use `.env.example` as a template. If `.env` already exists,
do not overwrite it; make sure it contains `EXPO_PUBLIC_API_URL`.

## Run

Install a supported Node.js version and Android Studio with the Android SDK,
Platform Tools, and Command-line Tools. Expo Go is not suitable because this
app requires the SQLCipher native module.

From Windows Command Prompt:

```bat
cd /d C:\LMSApp\mobile
if not exist .env copy .env.example .env
notepad .env
node --version
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "ANDROID_SDK_ROOT=%ANDROID_HOME%"
set "PATH=%PATH%;%ANDROID_HOME%\platform-tools"
set "JAVA_HOME=%ProgramFiles%\Android\Android Studio\jbr"
set "PATH=%JAVA_HOME%\bin;%PATH%"
java --version
where adb
adb devices
npm ci
npm run typecheck
npx expo run:android
```

Use Node.js 22.13+, 24.3+, or 26+; Expo SDK 58 does not support Node.js 25.
Install Android Studio's Android SDK, Platform Tools, and Command-line Tools
before running these commands. The `set` commands above assume Android Studio's
default SDK directory; replace it with your SDK location if needed. They apply
only to the current Command Prompt window. `adb devices` must list a connected
device or running emulator. The `JAVA_HOME` line assumes Android Studio's
default install location and uses its bundled JDK; adjust it if installed
elsewhere.

`npx expo run:android` builds and launches the custom native development app.
After it is installed, `npm start` can start the JavaScript bundler in a later
session. A local iOS build requires macOS; hosted EAS builds need separate EAS
project configuration.

The app supports password sign-in, student email-code sign-in, and the existing
two-factor login/setup flow. Signed-in users can browse role-authorized courses,
read lessons when course access is granted, view course schedules and
announcements, download course resources, and work with assignments and
discussions. Course data is cached for up to seven days, shortened when course
access expires. Assignment submissions and discussion posts can be saved
locally and queued to synchronize when online. Queued assignment submissions
are sent only before their due date; the API uses mutation IDs to make retries
safe.

## Native development build and offline data

The SQLite plugin is configured with SQLCipher. Expo Go does not include this
native configuration. Rebuild the native app whenever native dependencies or
plugin configuration changes. A local iOS build requires macOS; hosted EAS
builds need separate EAS project configuration.

Cached course content is account-partitioned and expires within seven days or
at the known course-access expiry, whichever comes first. A server-side 401
clears cached content and signs the user out; a 403 clears that course's cached
content. Cached API data and draft text are held in the account-partitioned,
SQLCipher-encrypted database, with its key in SecureStore. Drafts are retained
until synced or deleted. Downloaded resources and assignment attachments are
kept in account-specific folders in the app's private document directory;
their file contents rely on platform app-storage protection rather than
SQLCipher file encryption. Assignment files retain the backend's 10 MB
per-file limit. Google sign-in is not implemented in the native app.
