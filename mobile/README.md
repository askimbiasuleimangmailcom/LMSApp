# LMSApp Mobile

The native app is a separate Expo + React Native + TypeScript client. It uses
the existing LMS API and does not introduce a new backend or database.
Use Node.js 22.13+, 24.3+, or 26+; Expo SDK 58 does not support Node.js 25.

## Configure the API

Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to the deployed API
origin ending in `/api`, or to a development API URL reachable from the device.
Do not use `localhost` when testing on a physical phone; use the development
computer's LAN address instead. Expo public variables are bundled into the app
and must never contain secrets.

## Run

```powershell
cd C:\LMSApp\mobile
npm ci
npm start
```

Use the Expo Go app to open the development server QR code. Android and iOS
device builds require their respective native build tooling or an EAS build.

The initial app supports password sign-in, student email-code sign-in, and the
existing two-factor login/setup flow. Google sign-in and learning features are
not yet implemented in the native app.
