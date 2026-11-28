// @ts-check
import eslint from '@eslint/js';
import angular from 'angular-eslint';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.angular/**',
      '**/coverage/**',
      '.vercel/**',
      '.worktrees/**',
      // React Native app with its own toolchain (not an npm workspace): npm --prefix apps/mobile run check
      'apps/mobile/**',
    ],
  },
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      // `any` is only allowed with an eslint-disable comment explaining why (SPEC.md 12.5).
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Shared schemas end up in the browser bundle: classic `zod` adds ~400 kB.
    files: ['packages/shared/**/*.ts', 'apps/web/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'zod', message: "Use `import * as z from 'zod/mini'` (tree-shakable)." },
            {
              name: '@garmin/fitsdk',
              message:
                "Garmin's FIT licence forbids shipping the SDK – use '@mundfuld/shared/fit' (docs/decisions/beta-garmin.md).",
            },
          ],
        },
      ],
    },
  },
  {
    // The only places allowed to use Garmin's FIT SDK: dev-time fixture generation and the
    // cross-check test (never bundled).
    files: ['packages/shared/src/fit.sdk-crosscheck.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'zod', message: "Use `import * as z from 'zod/mini'` (tree-shakable)." }],
        },
      ],
    },
  },
  {
    files: ['apps/web/**/*.ts'],
    extends: [...angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      // Angular DI needs runtime class references, so type-only imports would break injection.
      '@typescript-eslint/consistent-type-imports': 'off',
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
    },
  },
  {
    files: ['apps/web/**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
  },
);
