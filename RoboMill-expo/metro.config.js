// RoboMill-expo/metro.config.js
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const webAppLib = path.resolve(__dirname, '../RoboMill-app/lib');

config.watchFolders = [webAppLib];

// Redirect the relative ./supabase import inside RoboMill-app/lib files
// to our Expo-compatible version (uses EXPO_PUBLIC_ vars instead of NEXT_PUBLIC_).
const originalResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName === './supabase' &&
    context.originModulePath.replace(/\\/g, '/').includes('RoboMill-app/lib')
  ) {
    return {
      filePath: path.resolve(__dirname, 'lib/supabase.ts'),
      type: 'sourceFile',
    };
  }
  return originalResolve
    ? originalResolve(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};

config.resolver.extraNodeModules = {
  '@lib': webAppLib,
  '@/lib': webAppLib,
};

module.exports = config;
