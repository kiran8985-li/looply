import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescriptRules from "eslint-config-next/typescript";

const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "src/generated/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  ...coreWebVitals,
  ...typescriptRules,
  {
    // An argument kept only to match a port's signature is named with a leading underscore.
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // CLAUDE.md section 4: the domain stays plain TypeScript, so the stack can be swapped.
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "react", "react-dom", "@prisma/*", "pg", "@/adapters/*", "@/app/*", "@/generated/*"],
              message:
                "src/domain must stay free of framework, database and vendor imports (CLAUDE.md section 4). Put it behind a port instead.",
            },
          ],
        },
      ],
    },
  },
];

export default config;
