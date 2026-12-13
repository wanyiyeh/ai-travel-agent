import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // The main entry loads every icon, which breaks unit tests on Windows
      // (#432); types alone are fine, they vanish at build time.
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "pulsoicon-react",
              message:
                'Import each icon from "pulsoicon-react/icons/<name>" in src/components/ui/icons.tsx.',
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // uiflow design tooling: copied script and generated output
    ".claude/**",
    "scripts/design-lint.js",
    "screenshots/**",
    "test-results/**",
    "playwright-report/**",
  ]),
]);

export default eslintConfig;
