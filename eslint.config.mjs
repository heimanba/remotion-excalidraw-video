import { config } from "@remotion/eslint-config-flat";

export default [
  ...config,
  {
    rules: {
      // 允许以下划线开头的参数（表示有意不使用）
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];
