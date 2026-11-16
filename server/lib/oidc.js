const DISCOVERY_TTL_MS = 10 * 60 * 1000;

/**
 * Verifies a Bearer token by calling the issuer's userinfo endpoint.
 * Returns the claims (must contain `sub`) or null.
 */
export function createOidcVerifier({ issuerUrl, fetchImpl = fetch, now = Date.now, timeoutMs = 5000 }) {
  let cache = null;
  let cacheExpiry = 0;

  async function discovery() {
    if (cache && now() < cacheExpiry) return cache;
    const url = `${issuerUrl.replace(/\/+$/, '')}/.well-known/openid-configuration`;
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`OIDC discovery failed: HTTP ${res.status}`);
    cache = await res.json();
    cacheExpiry = now() + DISCOVERY_TTL_MS;
    return cache;
  }

  return async function verify(token) {
    if (!token) return null;
    try {
      const doc = await discovery();
      if (!doc.userinfo_endpoint) throw new Error('OIDC discovery missing userinfo_endpoint');
      const res = await fetchImpl(doc.userinfo_endpoint, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const claims = await res.json();
      return claims && typeof claims.sub === 'string' && claims.sub ? claims : null;
    } catch (err) {
      console.error('Token verification failed:', err.message);
      return null;
    }
  };
}
