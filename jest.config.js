const path = require('path');
const os = require('os');

module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  collectCoverageFrom: [
    '**/*.(t|j)s',
    '!**/*.module.ts',
    '!**/*.spec.ts',
    '!**/main.ts',
    '!**/dto/**',
    '!**/test-utils/**',
  ],
  coverageDirectory: '../coverage',
  testEnvironment: 'allure-jest/node',
  testEnvironmentOptions: {
    resultsDir: path.resolve(__dirname, '..', 'allure-results'),
    environmentInfo: {
      project: 'lms-backend',
      test_layer: 'unit',
      os_platform: os.platform(),
      os_release: os.release(),
      node_version: process.version,
    },
  },
  setupFilesAfterEnv: ['<rootDir>/test-utils/jest.setup.ts'],
};
