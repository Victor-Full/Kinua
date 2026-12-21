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
              group: [
                "react",
                "react-dom",
                "next",
                "next/*",
                "@tanstack/*",
                "**/components/**",
                "**/features/**",
                "**/app/**",
                "**/shared/**",
              ],
              message: "engines/ não pode depender de React nem de telas.",
            },
          ],
        },
      ],
    },
  },
  {
    // Hooks e utilidades compartilhadas não conhecem as telas que os usam.
    files: ["shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "**/components/**",
                "**/features/**",
                "**/app/**",
                "**/http/client",
              ],
              message:
                "shared/ depende só de engines/ (e de vision/ para a câmera).",
            },
          ],
        },
      ],
    },
  },
  {
    // O acesso ao backend passa sempre pelos contratos de engines/api.
    files: [
      "app/**/*.{ts,tsx}",
      "components/**/*.{ts,tsx}",
      "features/**/*.{ts,tsx}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/http/client"],
              message: "Use as operações de engines/api/endpoints.",
            },
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Use engines/api/endpoints." },
        { name: "confirm", message: "Use useConfirm de shared/ui." },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "window",
          property: "confirm",
          message: "Use useConfirm de shared/ui.",
        },
      ],
      // Um só lugar para o comportamento e a acessibilidade de cada controle.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "JSXOpeningElement[name.name=/^(button|input|select|textarea|table)$/]",
          message: "Use os componentes de shared/ui.",
        },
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
