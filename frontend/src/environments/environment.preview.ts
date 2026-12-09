// Static preview build (no server rewrites): hash URLs.
export const environment = {
  production: true,
  // The static preview has no server: it runs on the in-browser demo data.
  useMockApi: true,
  apiBaseUrl: '/api',
  /** Hash URLs (/#/patients) for static hosting without a server fallback. */
  hashRouting: true,
  mockLatency: [180, 420] as [number, number],
};
