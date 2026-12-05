# Experimental V3 web authentication boundary

The standalone web frontend in `packages/desktop-v3` is separate from the V3 streaming engine embedded in the stable desktop app. Before reusing it for Android, the following changes reduce exposure of authentication credentials:

- Device-code authorization is explicitly initiated and cancellable. A cancelled or superseded attempt cannot commit late credentials.
- User and Xbox tokens are retained in memory for the current application session; the legacy localStorage key is removed without reading it. Users must sign in again after reloading. This is intentional until a reviewed native credential store exists.
- Authentication RPCs bypass the React Query cache. Logout clears the application query cache. Debug views and authentication response logging have been removed.
- The web HTTP client uses POST for all tRPC procedures. The Pages adapter accepts POST queries, rejects URL input and sends no-store headers. Existing GET-based experimental clients must update together.

Windows Electron profiles use a separate native account picker. The main process runs device authorization, stores only the refresh credential under Windows OS encryption, and exchanges it for fresh Xbox tokens when a saved account is opened. The renderer receives account summaries and in-memory Xbox tokens. For stream transfer, the main process uses the refresh credential for the current account and checks that the stream bearer token belongs to that account. Switching or removing an account clears the active session credentials in the application. Removing a saved account removes its local encrypted credential. Restoring a saved account requires a newly verified matching Xbox identity; unavailable profile verification fails closed rather than associating new credentials with the previous label. Device-code responses are validated, their displayed destination is restricted to known Microsoft sign-in pages, and expired or cancelled attempts cannot restore a saved account.

Desktop preference backups contain settings only. Changing the local Electron profile changes which settings and accounts are available. The Windows credential store is scoped to the Windows user and separate from the web preview and other Greenlight profiles.

Cloud library collections contain title identifiers stored on this device with the saved account. The picker exposes only account summaries. The desktop bridge accepts collection changes for the active saved account, and removing that account also removes its collections. Temporary and web sign-ins keep the collections in memory.

A public deployment still needs reviewed authorization, rate limiting, request logging, upstream host/session validation, and credential handling.

The shared player server now restricts streaming requests to production Xbox GSSV origins and validates session paths against the stream type. Redirects are rejected, including during transfer-token exchange. The new `streaming_stop_stream` mutation returns an acknowledged HTTP status, accepting 404/410 as already stopped. A standalone client must still wire this mutation into its own session ownership lifecycle; this is not a complete remote-access authorization model.

The web worker accepts JSON POST RPC requests with at most 16 named procedures and a 2 MiB request-body limit enforced while reading the stream. Encoded request bodies, invalid procedure paths, opaque browser origins and cross-origin Fetch Metadata are rejected before dispatch. Clients without Fetch Metadata remain supported for private testing; these checks are defense in depth, not gateway authentication or authorization. Keep the backend private and access-controlled; deployment still requires rate limits, request deadlines, safe logs and trusted reverse-proxy configuration.
