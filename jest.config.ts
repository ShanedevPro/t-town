import type { JestConfigWithTsJest } from 'ts-jest';

const jestConfig: JestConfigWithTsJest = {
  preset: 'ts-jest/presets/default-esm',
  // Runtime databases and preview/dependency caches are not source modules.
  modulePathIgnorePatterns: ['<rootDir>/.runtime/'],
  testPathIgnorePatterns: ['<rootDir>/node_modules/', '<rootDir>/tests/browser/', '<rootDir>/.runtime/'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: true,
        tsconfig: {
          jsx: 'react-jsx',
          module: 'ESNext',
          moduleResolution: 'Node',
        },
      },
    ],
  },
  moduleNameMapper: {
    '\\.css$': '<rootDir>/src/testStyleMock.ts',
  },
};
export default jestConfig;
