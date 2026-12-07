# Mobile Admin App

This separate Expo app for iOS and Android opens the existing responsive admin portal. Sign in with a provisioned administrator account; the backend continues to enforce roles and permissions. The app requires a network connection.

## Run

Install Node.js and configure the HTTPS backend origin:

```sh
cd admin-mobile
cp .env.example .env
# Set EXPO_PUBLIC_ADMIN_URL to the backend origin, without a path.
npm install
npm start
```

Install an Expo Go version compatible with SDK 58 and scan the QR code. The backend must be reachable from the device and use HTTPS with a trusted certificate. For local development, expose the backend through a trusted HTTPS endpoint; `localhost` on a phone refers to the phone itself. Restart Expo after changing the URL. For native builds use `npm run android` or `npm run ios` with the appropriate platform toolchain.

The portal handles sign-in and sign-out using its existing browser session. Sign out from the portal when finished, especially on shared devices. The app opens external HTTPS links in the device browser and blocks other schemes and insecure navigation. The address is part of the app configuration, not a secret; do not put credentials in it. Deployments must also enforce HTTPS for all backend traffic.

Web push notifications and other browser-dependent features may not work inside a mobile WebView. Before release, verify admin login, sign-out, navigation, forms and image uploads on physical iOS and Android devices, and configure signing and store metadata.
