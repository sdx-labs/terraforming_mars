# Rendered table checks

`npm run test:browser` builds the application and runs eight headless Chromium journeys through the actual embedded HTML, JavaScript and CSS. Python 3 and `playwright==1.62.0` are required; install `tests/browser/requirements.txt` in your development environment. The runner uses `MARS_BROWSER_EXECUTABLE` when set, otherwise an installed `chromium`, otherwise Playwright's installed Chromium (`python -m playwright install chromium`). Node dependencies still come from `npm ci`.

The test-only server binds an ephemeral port on `127.0.0.1` and serves the built Worker’s assets through Miniflare. It contains synthetic six-seat and solo projections generated from the pinned engine. Browser routes replace API responses with those fixtures and reject any external request. Captured commands test the client's exact submission shape; they are not accepted engine decisions or authentication evidence. The runner closes each browser context and the server. No credentials, production host, database or saved game are used.

The journeys cover:

- Desktop fit at 1440×900 and 1366×768, with reachable confirmation after moving Decision into short or narrow slots.
- Native pointer resizing, keyboard resizing, HTML drag-and-drop, position-menu focus, phone transitions and layout reload, with an edited two-steel/13-M€ payment preserved until reload. Layout storage retains only its four allowed fields; private selections are not persisted there.
- Resource text bounds and table-name readability at 320×720, 390×844 and 760×1024; no page-level horizontal overflow and all six resource controls at least 44px high.
- Phone panel navigation, rules-reference focus restoration and one explicit confirmation with the original nested response.
- Readable map zoom, fitted overview through every clipping ancestor, selected-space focus, rules-return focus and retained original selection/payment. The supported detail range is 80–200%; Fit is an explicit overview and can have smaller targets. Polygon dimensions are measured with browser DOM geometry, excluding Playwright’s expanded SVG interaction box.
- Native Home/End navigation through all spaces, including the off-Mars colonies, with scrolling to the focused tile and one roving tab stop. Inspecting an unavailable target never selects it.
- The same map and choices remain usable in short bottom/narrow left slots and 320/390px phone views; unknown unmapped choices do not offer a destination shortcut.
- Starting cards, a 50-card hand/long names, solo final greenery and 683×384 reflow. The last viewport approximates the CSS space available at 200% zoom on 1366×768; it does not test browser zoom, font enlargement or an on-screen keyboard.

Screenshots and the server log are written under ignored `outputs/browser-workspace/`; `MARS_BROWSER_OUTPUT` changes that destination. To compare an earlier built Worker, copy it under this checkout and set `MARS_BROWSER_WORKER` to that path. Assets must stay fixed during a run. The fixture runner is never bundled into the Site.

This is repeatable browser evidence for the specified fixtures and Chromium version, not complete visual or accessibility acceptance. Native touch devices, screen readers, other browsers, audio, actual zoom/keyboard behavior, hosted sign-in/save recovery and six-human usability still need separate checks. The version 28 artifact reproduced a 10.53px-wide selected hex in the 1366×768 fixture. The revised default measures 55.40px, and minimum detail zoom measures 44.32px. Readable detail scrolls when space is limited; Fit exposes the entire map as an overview. Short panels can also scroll their controls and inspector. These measured paths do not complete whole-game visual or human acceptance.
