let cachedCsrfToken: string | null = null;

/**
 * Fetches a fresh CSRF token from the API and caches it.
 */
export async function fetchCsrfToken(): Promise<string> {
  try {
    const res = await fetch('/api/auth/csrf', { credentials: 'include' });
    if (!res.ok) {
      throw new Error(`Failed to fetch CSRF token: ${res.status}`);
    }
    const data = await res.json();
    if (data.success && data.csrfToken) {
      cachedCsrfToken = data.csrfToken;
      return data.csrfToken;
    }
    throw new Error(data.error || 'CSRF token missing in response');
  } catch (err) {
    console.error('[CSRF Client] Error fetching token:', err);
    throw err;
  }
}

/**
 * Custom fetch wrapper that automatically fetches, attaches, and refreshes CSRF tokens.
 * Retries once if a state-changing request fails with a CSRF error.
 */
export async function csrfFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const method = options.method || 'GET';
  const isStateChanging = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());

  // Force credentials to be included to pass session cookies to SameSite endpoints
  options.credentials = 'include';

  if (isStateChanging) {
    if (!cachedCsrfToken) {
      try {
        await fetchCsrfToken();
      } catch (err) {
        console.error('[CSRF Client] Initial CSRF pre-fetch failed, proceeding anyway:', err);
      }
    }

    const headers = new Headers(options.headers || {});
    if (cachedCsrfToken) {
      headers.set('x-csrf-token', cachedCsrfToken);
    }
    options.headers = headers;
  }

  let response = await fetch(url, options);

  // If a 403 Forbidden is returned on a state-changing request, check if it is a CSRF Block
  if (response.status === 403 && isStateChanging) {
    const clone = response.clone();
    let isCsrfError = false;

    try {
      const data = await clone.json();
      if (data.error && data.error.toLowerCase().includes('csrf')) {
        isCsrfError = true;
      }
    } catch {
      try {
        const text = await clone.text();
        if (text.toLowerCase().includes('csrf')) {
          isCsrfError = true;
        }
      } catch {}
    }

    if (isCsrfError) {
      console.warn('[CSRF Client] CSRF verification failed. Refreshing token and retrying once...');
      try {
        const newToken = await fetchCsrfToken();
        const headers = new Headers(options.headers || {});
        headers.set('x-csrf-token', newToken);
        options.headers = headers;

        response = await fetch(url, options);
      } catch (refreshErr) {
        console.error('[CSRF Client] CSRF token refresh/retry failed:', refreshErr);
        if (typeof window !== 'undefined') {
          window.location.href = '/login?error=SessionExpired';
        }
        throw new Error('Session expired or CSRF token invalid. Redirecting to login.');
      }

      // If the retried request still returns a 403, and it's a CSRF error, fail and redirect
      if (response.status === 403) {
        const retryClone = response.clone();
        let stillCsrfError = false;
        try {
          const data = await retryClone.json();
          if (data.error && data.error.toLowerCase().includes('csrf')) {
            stillCsrfError = true;
          }
        } catch {}

        if (stillCsrfError) {
          console.error('[CSRF Client] CSRF error persisted after token refresh retry.');
          if (typeof window !== 'undefined') {
            window.location.href = '/login?error=SessionExpired';
          }
          throw new Error('CSRF validation failed after refresh. Redirecting to login.');
        }
      }
    }
  }

  return response;
}
