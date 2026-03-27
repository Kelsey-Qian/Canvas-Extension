import js from "@eslint/js";
import globals from "globals";

export default [
  // 1. GLOBAL IGNORES (Add this first)
  {
    ignores: [
      "**/assets/*.js", 
      "**/dist/**", 
      "**/build/**",
      "chat/assets/**"
    ]
  },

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