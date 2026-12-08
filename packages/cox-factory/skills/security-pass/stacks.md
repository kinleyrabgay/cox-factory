# Security checklists by stack

Read the section for the blueprint's `stack` (and `node-api` too for any server code in a full-stack app). These are places to look, not findings: report only what the diff makes exploitable.

## Web front ends (react, nextjs, angular)

- `dangerouslySetInnerHTML`, `[innerHTML]`, `bypassSecurityTrust*`, `v-html`, markdown or rich text rendered without a sanitizer.
- `href`/`src` built from user input without blocking `javascript:` and `data:` URLs.
- Tokens or PII in `localStorage`, URLs, analytics events or error reports.
- `postMessage` handlers that don't check `event.origin`; `window.open` without `noopener`.
- Secrets in client bundles: anything with `NEXT_PUBLIC_`, `VITE_`, `environment.ts` or a hard-coded key.
- Next.js: server actions and route handlers without an auth check (they are public endpoints), `revalidate`/cache that serves one user's data to another, middleware matchers that skip a protected path, SSRF through `fetch(url)` or `next/image` remote patterns built from input.
- Angular: `HttpInterceptor` that attaches the token to third-party hosts; route guards used as the only access control.

## Node API (node-api, and server code anywhere)

- Every new route: who may call it, and does the handler check that the object belongs to the caller (IDOR)?
- Query building with string concatenation or template literals; ORM `raw`/`$queryRawUnsafe`; Mongo queries that accept objects from the body (`{ $ne: null }`).
- `child_process` with a shell and input in the command; `path.join(base, input)` without checking the result stays under `base`.
- `JSON.parse`/`Object.assign`/deep merge of input into objects (prototype pollution); `eval`, `new Function`, `vm`.
- Outbound requests to URLs from input (SSRF), including webhooks and image fetchers.
- CORS with `origin: true` or `*` plus credentials; cookies without `httpOnly`, `secure`, `sameSite`.
- Missing rate limits on login, signup, password reset and OTP routes; reset tokens that are guessable or don't expire.
- File uploads: type checked by extension only, stored under a user-chosen name, served from the app origin.
- Mass assignment: `create(req.body)` letting a caller set `role`, `ownerId` or `price`.

## Python (python)

- `subprocess` with `shell=True`, `os.system`, f-strings in SQL, `cursor.execute(query % args)`.
- `pickle`, `yaml.load` without `SafeLoader`, `eval`/`exec` on input.
- Django: `|safe`, `mark_safe`, `extra()`/`raw()`, views missing `login_required` or object permission checks, `DEBUG=True`.
- FastAPI/Flask: dependencies that skip auth on new routes, `send_file` with a path from input, `requests.get(url)` from input (SSRF), `verify=False`.

## Mobile (flutter, react-native)

- Secrets and API keys in the app binary (anything in `.dart`, `.env` bundled by `flutter_dotenv` or `react-native-config`) are public: the backend must not trust them.
- Tokens in `SharedPreferences`/`AsyncStorage` instead of Keychain/Keystore (`flutter_secure_storage`, `react-native-keychain`).
- Deep links and universal links that act (log in, pay, change settings) without confirming who opened them.
- WebViews with JavaScript enabled loading remote or input-built URLs; JS bridges exposed to them.
- Certificate checks turned off (`badCertificateCallback => true`, custom `TrustManager`), cleartext HTTP allowed in `AndroidManifest.xml`/`Info.plist`.
- Logs that print tokens or PII (`print`, `debugPrint`, `console.log` ship in release builds unless stripped).
- Exported Android components (`android:exported="true"`) and permissions the change adds.

## Any stack

- New dependencies: known advisories (`npm audit`, `pip-audit`, `flutter pub outdated`), typosquats, install scripts.
- Feature flags or config that default to "on" or "open".
- Errors that echo stack traces, SQL or internal hosts to the user.
