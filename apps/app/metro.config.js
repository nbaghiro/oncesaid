// Expo detects the pnpm workspace and watches the monorepo root on its own.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// The sample journal's peaks files, bundled only in development builds.
config.resolver.assetExts.push("bin");

module.exports = config;
