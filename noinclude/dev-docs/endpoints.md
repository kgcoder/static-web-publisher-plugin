# Custom Endpoints / Rewrite Rules

| URL pattern | Query var | Handler |
|-------------|-----------|---------|
| `^static/(.+)$` | `doc_viewer_matches` | `stwbpb_send_doc_file()` — serves files from `ABSPATH/static-documents/` |
| `^json-comments/?(.+)?$` | `json_comments_custom_matches` | `stwbpb_send_comments_json_from_post()` |
| `^sw-proxy/?$` | `sw_proxy_request` | `stwbpb_proxy_fetch()` |
| `^sw-comment-form/?$` | `sw_comment_form_request` | `stwbpb_handle_comment_form()` |

All rules use priority `top`. After adding or changing rewrite rules, go to **Settings > Permalinks** and click **Save Changes**.

The proxy can be switched off with **Settings > Disable proxy endpoint** (`disable_proxy`). `stwbpb_proxy_fetch()` then answers every request with 403 and an `X-RW-Proxy-Disabled: 1` header before any other check. The reader gets `vcReaderData.proxyDisabled` and doesn't call the proxy at all. Instead, `HostAdapter.fetchWebPage()` shows a popup that links to the RW Reader extension. It shows the same popup when it gets a 403 with that header, which covers pages cached before the switch was turned on.

The proxy has no rate limiting or response caching yet. The planned options are in [../Proxy_hardening_todo.md](../Proxy_hardening_todo.md).

## Static Document Files

Standalone `.hdoc`, `.cdoc`, `.condoc` files can be placed in `ABSPATH/static-documents/` (i.e., the `static-documents` folder in the WordPress site root). They are served inline (not as downloads) via the `/static/filename.ext` URL, which allows the browser extension to intercept and render them.
