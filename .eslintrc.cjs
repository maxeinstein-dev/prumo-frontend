module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react-hooks/recommended',
  ],
  ignorePatterns: ['dist', '.eslintrc.cjs', 'tests/dialog-sim/out', 'android'],
  parser: '@typescript-eslint/parser',
  plugins: ['react-refresh', '@typescript-eslint'],
  rules: {
    'react-refresh/only-export-components': [
      'off', // Disabled - contexts and providers export both components and hooks
    ],
    '@typescript-eslint/no-explicit-any': 'off', // Disabled - some any types are necessary for flexibility
    '@typescript-eslint/no-unused-vars': ['error', { 
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
    }],
  },
  overrides: [
    {
      // The tests and the build scripts run in Node, not in the browser.
      files: ['tests/**', 'scripts/**'],
      env: { node: true, browser: true },
    },
  ],
}
