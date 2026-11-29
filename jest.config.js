module.exports = {
  preset: 'react-native',
  globalSetup: '<rootDir>/jest/globalSetup.js',
  setupFiles: ['<rootDir>/jest.setup.js'],
  modulePathIgnorePatterns: ['<rootDir>/ios/Pods'],
  moduleNameMapper: {
    '^jalaliday$': '<rootDir>/jest/jalaliday.mock.cjs',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-reanimated|react-native-svg|react-native-url-polyfill|lucide-react-native|dayjs|jalaliday)/)',
  ],
  testMatch: ['**/__tests__/**/*.test.ts', '**/__tests__/**/*.test.tsx', '**/*.test.ts', '**/*.test.tsx', '<rootDir>/scripts/*.test.js'],
};
