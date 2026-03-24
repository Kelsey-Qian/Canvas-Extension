import js from "@eslint/js";
import globals from "globals";

export default [
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.webextensions,
      }
    },
    rules: {
      "no-unused-vars": "warn",
      "no-console": "off"
    }
  },

  {
    files: ["**/*.js", "**/*.test.js", "babel.config.js"],
    languageOptions: {
      globals: {
        ...globals.node,
      }
    }
  },

  {
    files: ["**/*.test.js"],
    languageOptions: {
      globals: {
        ...globals.jest,
      }
    }
  }
];