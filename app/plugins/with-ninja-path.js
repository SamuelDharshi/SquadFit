const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Windows only: the ninja bundled with CMake 3.22 fails on paths over 260
 * characters. Set NINJA_PATH to ninja 1.12+ before building. Without the
 * variable this changes nothing.
 */
module.exports = (config) =>
  withAppBuildGradle(config, (config) => {
    const gradle = config.modResults;
    if (!gradle.contents.includes('NINJA_PATH')) {
      gradle.contents = gradle.contents.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {
        if (System.getenv("NINJA_PATH")) {
            externalNativeBuild { cmake { arguments "-DCMAKE_MAKE_PROGRAM=" + System.getenv("NINJA_PATH") } }
        }`,
      );
    }
    return config;
  });
