import { defineConfig, mergeConfig } from 'vitest/config';
import e2e from './vitest.e2e.config.ts';

const config = mergeConfig(e2e, defineConfig({ test: { testTimeout: 300_000 } }));
config.test!.include = ['tests/live/**/*.test.ts'];
export default config;
