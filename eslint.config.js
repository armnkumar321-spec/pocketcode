import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist',
      '**/dev-dist',
      '**/node_modules',
      '**/coverage',
      '**/playwright-report',
      '**/test-results',
      'apps/mobile/android',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/web/public/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    // The test APK's launcher page runs in the Android WebView.
    files: ['apps/mobile/www/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['apps/mobile/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    // k6 scripts run in k6's own JS runtime.
    files: ['infra/load/**/*.js'],
    languageOptions: { globals: { __ENV: 'readonly', __VU: 'readonly', console: 'readonly' } },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true, extraHOCs: ['withQuery'] },
      ],
    },
  },
  {
    files: [
      'apps/api/**/*.ts',
      'apps/exec-adapter/**/*.ts',
      '**/*.config.{js,ts}',
      '**/scripts/**/*.{js,mjs}',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
);
