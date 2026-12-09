// Development environment: `ng serve` proxies /api to the backend on port 8080 (proxy.conf.json).
// Set `useMockApi` to true to run the front end alone with the in-browser demo data.
export const environment = {
  production: false,
  useMockApi: false,
  apiBaseUrl: '/api',
  /** Hash URLs (/#/patients) for static hosting without a server fallback. */
  hashRouting: false,
  /** Simulated network latency for the mock API, in ms [min, max]. */
  mockLatency: [180, 420] as [number, number],
};
