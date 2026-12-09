const civicLink = process.env.EXPO_PUBLIC_CIVICLINK === '1';

module.exports = ({ config }) => {
  if (!civicLink) return config;

  const locationWhenInUse = 'Chivar CivicLink uses your location to show your position and nearby campus services on the map.';
  const locationAlways = 'When you explicitly trigger Campus SOS, Chivar CivicLink can keep sharing your location while your phone is locked until the event ends.';
  const camera = 'Chivar CivicLink uses the camera only when you choose to scan a supported campus QR code or attach a photo.';
  const photos = 'Chivar CivicLink lets you choose a photo only when you choose to attach one.';

  return {
    ...config,
    name: 'Chivar CivicLink',
    slug: 'chivar-civiclink',
    scheme: 'chivarciviclink',
    ios: {
      ...config.ios,
      bundleIdentifier: 'com.chivago.civiclink',
      infoPlist: {
        ...config.ios?.infoPlist,
        NSLocationWhenInUseUsageDescription: locationWhenInUse,
        NSLocationAlwaysAndWhenInUseUsageDescription: locationAlways,
        NSCameraUsageDescription: camera,
        NSPhotoLibraryUsageDescription: photos,
      },
    },
    android: {
      ...config.android,
      package: 'com.chivago.civiclink',
    },
    plugins: (config.plugins ?? []).map((plugin) => {
      if (!Array.isArray(plugin)) return plugin;
      if (plugin[0] === 'expo-location') {
        return [plugin[0], {
          ...plugin[1],
          locationWhenInUsePermission: locationWhenInUse,
          locationAlwaysAndWhenInUsePermission: locationAlways,
        }];
      }
      if (plugin[0] === 'expo-camera') return [plugin[0], { ...plugin[1], cameraPermission: camera }];
      if (plugin[0] === 'expo-image-picker') return [plugin[0], { ...plugin[1], photosPermission: photos }];
      return plugin;
    }),
  };
};
