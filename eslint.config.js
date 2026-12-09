import js from '@eslint/js';
import globals from 'globals';
import eslintReact from '@eslint-react/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

// React checks (missing keys, unsafe DOM use and so on). eslint-plugin-react
// doesn't support ESLint 10, so this uses @eslint-react instead.
const reactRecommended = eslintReact.configs.recommended;

// @eslint-react repeats the Rules of Hooks checks that eslint-plugin-react-hooks
// (React's own plugin) already makes; keep React's and drop the copies.
const hookRuleNames = new Set(
  Object.keys(reactHooks.configs.recommended.rules).map((name) => name.split('/')[1]),
);
const reactRules = Object.fromEntries(
  Object.entries(reactRecommended.rules).filter(
    ([name]) => !hookRuleNames.has(name.replace('@eslint-react/', '')),
  ),
);

export default [
  { ignores: ['dist', 'analytics-api/**'] },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    settings: reactRecommended.settings,
    plugins: {
      ...reactRecommended.plugins,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactRules,
      ...reactHooks.configs.recommended.rules,
      // Style preferences from @eslint-react that this codebase doesn't follow:
      // index keys are fine for the fixed lists they're used on here (chart ticks,
      // story lines, skeleton rows), and refs aren't all named "...Ref".
      '@eslint-react/no-array-index-key': 'off',
      '@eslint-react/naming-convention-ref-name': 'off',
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    files: ['api/**/*.{js,jsx}', 'src/**/*.test.js', 'vite.config.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: {
        ...globals.node,
        ...globals.browser,
        fetch: 'readonly',
        Response: 'readonly',
        Headers: 'readonly',
        Request: 'readonly',
      },
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      'no-undef': 'error',
    },
  },
];
