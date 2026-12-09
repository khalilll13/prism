export const environment = {
  production: true,
  // The real backend (Spring Boot behind Nginx at /api).
  useMockApi: false,
  apiBaseUrl: '/api',
  /** Hash URLs (/#/patients) for static hosting without a server fallback. */
  hashRouting: false,
  mockLatency: [180, 420] as [number, number],
};
