# Proxy Hardening — TODO

Planned protections for the `/sw-proxy/` endpoint (`stwbpb_proxy_fetch()` in [includes/proxy.php](../includes/proxy.php)).

## Current state

The proxy can be turned off entirely with the `disable_proxy` setting (see [dev-docs/endpoints.md](dev-docs/endpoints.md)). While the proxy is enabled, it checks that:

- `source_url` and `target_url` are http(s)
- `source_url` resolves to a post
- that post's effective display mode is `doc_in_reader`
- `target_url` is in the post's connection allowlist (or is its `_condoc_main_url` when `for_condoc` is set)

Nothing limits how often a client can call it. The only caching is the allowlist transient in `stwbpb_get_allowed_proxy_urls()`. Every request goes straight to `wp_remote_get()`, so a script that loops over a legitimate `source_url`/`target_url` pair makes the server hit that target on every call. That burdens the target site, ties up PHP workers, and puts our server's IP on the requests.

## Options (in priority order)

### 1. Cache proxied responses (recommended)

- Store the body and `Content-Type` in a transient keyed by `md5($target_url)`, with a TTL of about 10–15 minutes.
- Cache only 2xx responses.
- Serve from the cache when present.
- Result: the target site sees at most one request per URL per TTL, however often the endpoint is called. It also makes the reader faster.
- Keep the response size cap (option 3) so cached entries stay small.

### 2. Per-IP rate limiting

- Keep a transient counter keyed by `$_SERVER['REMOTE_ADDR']`, e.g. 60 requests/minute.
- Once the limit is exceeded, send `status_header(429)` with a `Retry-After` header and exit.
- Caveats:
  - Behind a CDN or reverse proxy, `REMOTE_ADDR` may be the proxy's IP. Trust `X-Forwarded-For` (or a similar header) only from known proxies.
  - Without a persistent object cache, transients are DB writes, so each request costs one write.
  - It isn't atomic: concurrent requests can slip past the counter. It's a coarse safety net, not a precise limiter.

### 3. Cap the cost of each fetch (recommended)

- Add `'limit_response_size' => 2 * MB_IN_BYTES` (or whatever suits documents) to the request args.
- Lower `timeout` from 15 to around 8 seconds.
- Switch `wp_remote_get()` to `wp_safe_remote_get()`. The current call follows redirects, so an allowlisted URL that redirects could make the server request internal or private addresses (SSRF). The safe variant rejects those.

### 4. Server / CDN level rate limiting

- nginx `limit_req`, Cloudflare rate-limiting rules, etc.
- Most robust, but outside the plugin. Worth mentioning in user-facing docs for site owners.

## Not worth doing

- **Nonce or referer checks.** Reader pages are often page-cached, so nonces go stale, and both are trivial for a script to fake.
