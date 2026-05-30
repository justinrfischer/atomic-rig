// RoboMill-expo/babel.config.js
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      [
        'module-resolver',
        {
          alias: {
            '@lib': '../RoboMill-app/lib',
            '@/lib': '../RoboMill-app/lib',
          },
        },
      ],
      'react-native-reanimated/plugin',  // MUST be last
    ],
  };
};
