const { compilerOptions } = require("./tsconfig.json");

const folders = Object.entries(compilerOptions.paths).map(([alias, [folder]]) => [
  `^${alias.replace("*", "(.*)")}$`,
  `<rootDir>/${folder.replace("*", "$1")}`,
]);

module.exports = {
  preset: "jest-expo",
  testMatch: ["<rootDir>/tests/unit/**/*.test.ts?(x)"],
  modulePaths: ["<rootDir>/node_modules"],
  moduleNameMapper: Object.fromEntries(folders),
};
