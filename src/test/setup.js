import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Tests never reach the internet: a stray request to ESPN from a test run can
// get this network rate-limited (403 "Access Denied") for the real site too.
// A test that needs data mocks its hook, or spies on fetch itself.
globalThis.fetch = async (url) => {
  throw new Error(`Tests must not make network requests (tried ${String(url)})`);
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});
