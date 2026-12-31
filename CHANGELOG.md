# Changelog

The OpenVibe Companion's releases. Each one is a `browser/manifest.json` version and a [GitHub
release](https://github.com/OpenVibers/OpenVibe.Extensions/releases); older entries are in the git
history.

## Unreleased

- **An agent can join one tab, when the owner says so.** Under a note that is out, *Let an agent join this tab* starts a live
  link at OpenVibe.Codes for that tab only (off each time; Codes decides who may, the owner only for now). A bar in the panel and
  a dot with the minutes left on the button show it. The agent gets the note's marks, a picture of the visible part with the
  whole covered list covered (the first one of a site only after *Send this*) and one mark's cleaned description; its pointers
  are blue letters on the page and its words and questions plain text in the panel. Another site pauses it; a second press,
  closing the tab or the panel ends it. In Firefox, a page that replaced the one the panel knew is joined anew.

- **A note opened again puts its marks back.** From the panel's list (or a note on openvibe.codes/workbench), the tab goes to
  the note's page by the page's own address and each mark goes back: on the same element, else on the element with the same
  words, else after waiting up to ten seconds for what comes late, at its kept place with "This place has changed". Nothing is
  pressed to find a mark, and the page learns nothing of the note. When Codes sends the files a note most likely comes from,
  they show under the note, each opening on git.openvibe.codes.
- **The Workbench's notes are shared by the staff.** Signed in, a note goes to OpenVibe.Codes by itself with its pictures; it is
  kept on the device first and goes out later when Codes does not answer. The panel lists everybody's notes by site, person and
  status, shows what somebody else marked, takes comments, and says when the same thing was marked already. The staff build signs
  in with one scope more (`workbench`); Codes asks OpenVibe.Network on every call who is staff.
- **The Workbench, for our staff** ([docs/workbench](docs/workbench/README.md), `workbench/`). On any page: pick an element,
  draw a box, an arrow or a line, set a pin or words; take a picture of the page, a part or the marks; write what is wrong;
  copy it all as one prompt that works in any agent. Each mark records what it is on, and on our sites the repository and the
  stylesheet rule. It is in the staff build only (`npm run pack:staff`): the store zips are made of `browser/` alone and a
  store build that finds any of it stops. It asks for no new right: the shortcut lets it onto one tab at a time.
- **A shop's codes past the first 200 reach the popup.** `lib/api.js` `coupons()` follows the Coupons
  API's `next` page by page (at most 10 pages, 2,000 codes) and returns one list, each code once. It
  takes only the offset and limit from `next` and asks its own origin for this shop's path, so a bad
  link cannot send the token elsewhere or loop. When a later page is busy, down or too slow it keeps
  the codes it has and says `complete: false`; signed out, refused or a shop that is gone fail as the
  first page would. A Coupons server that does not page yet gets the same single request as before. A later
  page that is not the one asked for (its `offset` differs, as from a release that ignores `?offset=`)
  also says `complete: false`.

## 0.9.2 — 2026-11-11

- **The side panel's Dock is OpenVibe.Shared 4.212.0** (was 4.124.0), copied from the release with the
  Companion's own two patches kept: the read-only Dock token renders the four server controls as links
  to openvibe.codes, and a Live frame that refuses embedding falls back to the still and a **Watch on
  openvibe.live** link (Firefox and an unlisted Chrome id never try the frame).
- The newer Dock brings its **Code** and **Actor** tabs, the one window (`ov-window.js`), the composer,
  the glyph set, the theme loader and the agent sheet/session, all bundled under `browser/shared/`
  because the extension's CSP allows no remote script.
- `AGENT_EMBED_EXTENSION_ORIGINS` on OpenVibe.Live is set to the extension's fixed Chrome id
  (`chrome-extension://bjcjcfcecpkkmfndegkjekoipdmbgakd`), so the panel can frame the agent stream.

## 0.9.1 — 2026-11-07

- **The side panel's agent view can read.** OpenVibe.Codes' two agent-view read routes now accept
  the Companion's Dock token (Network's private `<network>/dock` issuer and keys, the new
  `agent.view` scope only); the panel's four controls stay read-only and open openvibe.codes.
  OpenVibe.Live's embed lists an extension origin when the owner sets
  `AGENT_EMBED_EXTENSION_ORIGINS`.
- When Live's frame is refused (Firefox, whose extension id changes per install, or Chrome before the
  owner sets the id), the panel shows the still and a plain **Watch on openvibe.live** link instead of
  an empty frame. A rendered embed announces itself (`postMessage`, carrying nothing), so a refused
  frame is told apart from a loaded one.
- The OAuth grant asks for `agent.view` alongside `dock`, `activity` and `chat.read`.

## 0.9.0 — 2026-11-07

- **The side panel's Dock is the current released one.** `browser/shared/` moves from OpenVibe.Shared
  4.57.0 to 4.124.0: the Vibe tab, the timer, the realtime notification feed and the Agents tab's
  **agent view** — the person's desk stream, the task line and worked time, and the owner's
  **Pause/Resume**, **Curtain now**, **Mute/Unmute** and **End** controls. The new files are
  `dock-vibe.js`, `dock-agent.js`, `dock-timer.js` and `notification-live.js`; `dock.js`,
  `action-center.js`, `notification-ui.js`, `ov-mark.js` and `kit.css` are updated in place.
- **Manifest:** one host permission, `https://openvibe.codes/*`, for the agent view's API and its
  still. The CSP now allows that origin in `connect-src`, `frame-src https://openvibe.live` for the
  embed, `img-src 'self' blob:` for the still, and `style-src 'self' 'unsafe-inline'` because the
  Dock draws its own styles in a `<style>` element (scripts stay `'self'` only).
- `panel.js` passes OpenVibe.Codes' origin (`agentBase`) to the Dock; `lib/config.js` names it.
- `scripts/check-panel.js` and `test/panel.test.js` load the unpacked extension in headless Chrome
  and check the Agents tab draws the agent view with its four controls, its styles and no CSP
  refusal.
- Known, pending outside this repository: OpenVibe.Codes' session check refuses the Dock's
  `<network>/dock`-issued OAuth token, and OpenVibe.Live's `frame-ancestors` does not list an
  extension origin, so the live view stays hidden in production until one of them accepts it.

## 0.8.1 — 2026-11-06

- The side panel opens on the page's Dock state and follows it: `dock.open({ doc })` gets the tab,
  chat, agent and unread counts the page had, and the panel re-reads them every 30 s and when it
  comes back.

## 0.8.0 — 2026-11-06

- One-click Dock sign-in: the Network's OAuth public client `companion` (PKCE S256, no secret),
  read-only scopes `dock`, `activity` and `chat.read`; the access token in `storage.session`, the
  rotating refresh token in `storage.local`, and Sign out revokes the family. The 0.7.0 pasted
  token remains a fallback.

## 0.7.0 — 2026-10-30

- The OpenVibe Dock in the side panel (Chrome `side_panel`, Firefox `sidebar_action`) on every site:
  the released OpenVibe.Shared Dock (4.54.0, then 4.57.0), bundled because the CSP allows no remote
  script, reading and writing the same Network state as the Dock on a site.
