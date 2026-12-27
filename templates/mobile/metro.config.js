const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { compilerOptions } = require("./tsconfig.json");

const [sharedFolder] = compilerOptions.paths["@shared/*"];
const config = getDefaultConfig(__dirname);

config.watchFolders = [...config.watchFolders, path.resolve(__dirname, path.dirname(sharedFolder))];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules")];

module.exports = config;
