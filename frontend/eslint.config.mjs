import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-console": ["error", { allow: ["warn", "error"] }],
      // Débito conhecido: estes padrões serão eliminados nas Fases 1 e 2
      // (TanStack Query e hooks do engines/). Ficam como aviso, com teto no CI.
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  },
  {
    // Motores são TypeScript puro: nada de React, telas ou pipeline de análise.
    files: ["engines/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["react", "react-dom", "next", "next/*", "**/components/**", "**/app/**"],
              message: "engines/ não pode depender de React nem de telas.",
            },
          ],
        },
      ],
    },
  },
  {
    // O acesso ao backend passa sempre por engines/http.
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Use engines/http/client." },
      ],
    },
  },
  {
    ignores: [
      "coverage/**",
      ".next/**",
      "node_modules/**",
      "public/**",
      "next-env.d.ts",
      "playwright-report/**",
      "test-results/**",
    ],
  },
];

export default config;
