# Mobile Courier App

This Expo / React Native client targets iOS and Android. It supports courier sign-in, assigned deliveries, accept/reject and status actions, foreground GPS, an OpenStreetMap delivery map, navigation handoff, barcode/photo/signature proof, and an encrypted offline action queue.

## Run

Install Node.js, then configure the backend URL:

```sh
cd mobile
cp .env.example .env
# Set EXPO_PUBLIC_API_URL in .env to your backend origin.
npm install
npm run start:go
```

Install Expo Go compatible with SDK 58 on the phone and scan the QR code. On iOS, use the Camera app; on Android, use the scanner in Expo Go. The phone and development machine need network access to each other; if LAN discovery fails, use `npx expo start --go --tunnel`.

Use an HTTPS backend URL for physical devices and release builds. The default development URL is `http://10.0.2.2:8080` for an Android emulator and `http://127.0.0.1:8080` for an iOS simulator; neither points to the development machine from a phone. A physical device needs an HTTPS host address it can reach. Android debug builds allow local cleartext traffic; release builds and iOS block plain HTTP by default, so use HTTPS or configure a development-only exception for local testing.

For a native development build, run `npm run android` or `npm run ios` on macOS with the corresponding platform toolchain installed. After installing it, use `npm start` for subsequent Metro sessions. Native builds use SQLCipher for the offline queue; Expo Go uses AES-GCM-encrypted queue entries instead because it does not include SQLCipher. Both keep encryption keys in the platform secure store. Expo Go and native builds have separate device storage, so queued actions and saved credentials are not transferred between them. Expo Go is for development, not production deployments.

## Backend accounts and security

Create the first courier account by setting `PARCEL_BOOTSTRAP_COURIER_ID` and `PARCEL_BOOTSTRAP_PASSWORD` when starting the backend. The password must be at least 12 characters. Courier accounts are stored in PostgreSQL with BCrypt password hashes. Basic credentials are sent with each API request, so deploy the backend behind HTTPS and use a trusted certificate.

The encrypted offline queue is separated by courier ID on the device. It retries queued actions when the courier refreshes deliveries or returns to the app. Pending actions remain on the device after sign-out. Android device backup is disabled so an encrypted queue cannot be restored without its secure key. The client obtains a CSRF token from `GET /api/csrf` and sends it with state-changing API requests.

## OpenStreetMap and device behavior

The delivery map shows the courier's current device location and assigned delivery destinations with coordinates. Map tiles come from OpenStreetMap's standard tile service and display contributor attribution. The public tile service has a usage policy and is not a guaranteed production tile host; choose a tile provider suited to expected traffic for production.

Location is shared only while the app is active and permission is granted; the app does not request background location. Camera permission is requested when scanning a barcode or taking a proof photo.

## Device verification and releases

Before release, test sign-in and denied access with two courier accounts, each status transition, location permission denial/recovery, GPS updates while foregrounded, camera and barcode permissions, proof uploads, offline queuing/retry, and sign-out on physical iOS and Android devices.

Configure release signing, Apple Developer credentials, provisioning profiles, store metadata, privacy disclosures, and store review as required by the deployment. Release signing and physical-device tests require those external assets and devices.
