import js from '@eslint/js';
import globals from 'globals';
export default [
  { ignores: ['node_modules/', 'dist/', 'uploads/', 'uploads-private/'] },
  js.configs.recommended,
  { files: ['src/**', 'scripts/**', 'test/**', '*.js'], languageOptions: { globals: globals.node } },
  { files: ['web/sw.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['web/js/**', 'scripts/demo-*.js'], languageOptions: { globals: globals.browser } },
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_|^(req|res|next)$', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-control-regex': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
];
