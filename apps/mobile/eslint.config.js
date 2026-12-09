// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "node_modules/*", ".expo/*", "ios/*", "android/*"],
  },
  {
    rules: {
      // A web-HTML rule: apostrophes and quotes are fine in React Native <Text>.
      "react/no-unescaped-entities": "off",
      // Screens load their data in effects (there's no data library); the
      // rule is aimed at derived state, which isn't what these do.
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);
