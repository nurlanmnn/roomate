/**
 * Dynamic Expo config. Production API URL:
 * - Set EXPO_PUBLIC_API_URL in EAS (recommended): eas env:create --name EXPO_PUBLIC_API_URL --scope project
 * - Or export before local prebuild: EXPO_PUBLIC_API_URL=https://api.example.com npx expo prebuild
 *
 * iOS bundle ID must match the App ID you register in Apple Developer (change BUNDLE_ID below if needed).
 */
const BUNDLE_ID = 'com.roomate.app';

module.exports = () => {
  // Baked into release builds as `extra.apiUrl` — used by the API client and
  // `getPrivacyPolicyUrl()` (…/legal/privacy). Override with EXPO_PUBLIC_API_URL
  // in EAS if you add staging vs production later.
  const raw =
    process.env.EXPO_PUBLIC_API_URL ||
    process.env.API_URL ||
    'https://roomate-api.vercel.app';
  const apiUrl = raw.startsWith('http') ? raw : `https://${raw}`;

  return {
    expo: {
      name: 'Roomate',
      slug: 'roomate-app',
      // Opens invites: roomate://join/CODE. Also in ios/RoommateApp/Info.plist.
      scheme: 'roomate',
      version: '2.0.0',
      orientation: 'portrait',
      icon: './assets/icon.png',
      userInterfaceStyle: 'automatic',
      splash: {
        image: './assets/splash-icon.png',
        backgroundColor: '#1D3BA8',
        resizeMode: 'contain',
      },
      assetBundlePatterns: ['**/*'],
      ios: {
        supportsTablet: true,
        bundleIdentifier: BUNDLE_ID,
        infoPlist: {
          // Keep in sync with `orientation: 'portrait'` so release builds
          // (TestFlight) don’t rotate while the UI is portrait-first.
          UISupportedInterfaceOrientations: ['UIInterfaceOrientationPortrait'],
          'UISupportedInterfaceOrientations~ipad': ['UIInterfaceOrientationPortrait'],
          CFBundleDisplayName: 'Roomate',
          NSCameraUsageDescription:
            'Roomate uses the camera so you can take a profile or household photo.',
          NSPhotoLibraryUsageDescription:
            'Roomate needs access to your photo library so you can choose profile or household images.',
          NSPhotoLibraryAddUsageDescription:
            'Roomate may save images to your library when you export or share content.',
          NSLocationWhenInUseUsageDescription:
            'Roomate uses your location to set or suggest household addresses when you choose.',
          NSUserNotificationsUsageDescription:
            'Roomate sends reminders for chores, events, and household activity.',
        },
      },
      web: {
        favicon: './assets/icon.png',
      },
      plugins: [
        'expo-secure-store',
        'expo-font',
        'expo-web-browser',
        [
          'expo-notifications',
          {
            sounds: [],
          },
        ],
      ],
      extra: {
        eas: {
          projectId: 'fd1b9880-afd9-4ea4-863f-1fd639fbf8cf',
        },
        apiUrl,
      },
    },
  };
};
