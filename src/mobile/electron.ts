// The bits of "electron" the shared fetchers use (net.fetch), for the phone build.
// CapacitorHttp patches fetch on Android, so these requests skip browser CORS limits.
export const net = { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) };
export default { net };
