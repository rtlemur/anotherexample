# anotherexample.com

A permanent second origin for browser, CORS, cookie, redirect, and integration testing.

## Run locally
```bash
npm install
npm start
```

## Test
```bash
npm test
```

Run the local Chromium browser suite with:
```bash
npx playwright install chromium
npm run test:browser
```
Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an existing compatible Chromium binary. The suite intercepts analytics requests and uses local application responses for production-hostname tests.

## Analytics verification

The production GA4 tag loads only on `anotherexample.com` and `www.anotherexample.com`. Local and preview hostnames can exercise both UI flows without sending production analytics.

The Playground queues `playground_comparison_completed` once after it displays both results and the diagnosis. The event includes the Playground page URL without query or fragment and the control and target outcome categories.

Feedback queues `page_feedback_yes` or `page_feedback_no` on the first vote for a page in each browser profile. A visible confirmation shows the vote was recorded in the browser. If the tag is blocked, the vote can still be recorded and the analytics call can remain queued without reaching GA4.

To verify delivery on an authorized production session, use a clean browser profile and a fresh page or storage state for each vote. Check the deployed tag for measurement ID `G-5SFR35J7ME`, then check the event name in the browser data layer and the GA4 collection request. Confirm receipt in the matching property's DebugView with an approved debug session. If the browser sends the request but reports do not show the event, check the property and stream, consent settings, active data filters, and reporting delay. Local browser tests verify event queuing with a stubbed tag. Live receipt requires access to the deployed site and the GA4 property.

## Main endpoints
- `ANY /api/echo`
- `ANY /api/cors/open`
- `ANY /api/cors/credentials`
- `ANY /api/cors/lab` — configurable CORS response for the playground
- `ANY /api/status/:code`
- `ANY /api/delay/:ms`
- `GET /api/redirect`
- `GET /api/cookie/set|check|clear`
- `GET /api/health`

## CORS playground
Visit `/cors/playground` to compare a target with AnotherExample’s known-good control in the browser. The control uses sample header values and body content. The optional OPTIONS probe checks only AnotherExample’s built-in endpoints. For other targets, inspect OPTIONS in DevTools or paste the output from the generated curl command. The separate CORS Debugger at `/cors` guides tests from the application’s own origin.

## Safety
Public API requests are rate limited. Reflected request data omits authorization, cookies, Vercel/internal proxy headers, and related infrastructure metadata. Use test data only.

See `ROADMAP.md` for product direction.


## V1.1 preview second origin
The preview CORS Playground runs real browser-enforced cross-origin tests against `https://cors-preview.anotherexample.com`, which is mapped in Vercel to the `v1.1-preview` branch. Production should use a permanent second-origin hostname such as `cors.anotherexample.com` before merging the playground live.


## V1.1 URL-first CORS preview

The CORS Playground now leads with a developer's own URL, derives the browser origin for generated examples, and keeps the seven real-browser scenarios as a learning/debugging section. Client IP addresses are no longer included in public request snapshots. The page selects `cors-preview.anotherexample.com` outside production and `cors.anotherexample.com` on the production hostname.

## Diagnostic comparison iteration
The CORS page now leads with a two-test workflow: the developer's target API versus a controlled AnotherExample second-origin request. Arbitrary target URLs are not fetched server-side; this avoids turning the service into an open proxy/SSRF surface and preserves real browser CORS enforcement.

## Diagnostic hotfix
The first diagnostic build removed the `allowOrigin` control while legacy lab/scenario JavaScript still referenced it during page initialization. That exception prevented the **Build diagnostic tests** click handler from ever being attached. This build restores the control and adds a defensive initialization guard.

## Current stop point
Development paused August 27, 2026 on the V1.1 preview. The diagnostic front door works. The next iteration should make the post-click **Your diagnostic is ready** state unmistakable, place Test A/Test B first, and move request configuration into collapsed **Advanced options**. See `ROADMAP.md` for the full resume checklist.

## CORS Debugger iteration
Diagnosis-first flow: Test A and Test B appear immediately after starting; request configuration is under Advanced options. Product naming changed from CORS Playground to CORS Debugger.

## Diagnostic workflow refinement
Generated JavaScript is now secondary to the diagnostic workflow. Test A/Test B show concise summaries first, with code available on demand and explicit instructions to run both from the actual page origin in DevTools.

## Diagnosis button state
The primary button remains actionable after each run. Diagnostic readiness is displayed separately, and editing request inputs automatically marks the previous diagnostic stale so another diagnosis can be started without refreshing the page.

## Product direction — August 29, 2026
After core CORS/browser validation, V1.1 will add **Paste Console Result / Explain This Error**: deterministic interpretation of common browser CORS/network errors combined with the controlled Test A/Test B comparison.
