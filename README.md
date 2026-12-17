# Fanny

Fanny is a React and Express community app with a blue fan mascot, account
registration, private sessions, real-time chat, and a role-protected admin panel.
The supplied homepage screenshot informs the centered search-portal layout and
the supplied fan render is used as the Fanny mascot.

## Requirements

- Node.js 22 or newer
- npm

## Install and run

```sh
npm install
cp .env.example .env
```

Edit `.env` before starting. Set `SESSION_SECRET` to a private random value of
at least 32 characters and set `FANNY_ADMIN_PASSWORD` to a private password.
`FANNY_ADMIN_USERNAME` is prefilled with `garikthegamerxd`. Keep `.env` private:
it is excluded from Git. The first server start creates the administrator
account, stores its password as a bcrypt hash, and creates the SQLite database
under `data/`.

To enable Scramjet browsing, also set:

- `FANNY_PROXY_ALLOWED_HOSTS` to a comma-separated list of approved hostnames
  (the example file includes DuckDuckGo, Wikipedia, and MDN). Entries may include
  subdomains; wildcards and IP addresses are rejected.
- `FANNY_WISP_URL` to your own Wisp WebSocket endpoint. Production requires
  `wss://`; local development may use `ws://localhost`.
- `FANNY_PROXY_EGRESS_ENFORCED=true` only after that Wisp service is configured
  to enforce the same hostname allowlist on every outbound connection.

The browser stays disabled unless all three settings are present and valid.
Search queries use DuckDuckGo, so `duckduckgo.com` must be on the allowlist. Fanny checks
typed destinations before navigation; **that check does not constrain links,
redirects, or subresource requests inside a proxied page**. The Wisp service's
network-level enforcement is therefore required; a public or unrestricted Wisp
endpoint is not suitable. The flag is an operator assertion, not an automatic
test of the remote service.

```sh
npm run dev
```

Open the Vite URL printed in the terminal. The API and WebSocket chat run on
`127.0.0.1:3001` and are proxied by Vite during development. The command copies
the Scramjet runtime, WebAssembly module, and controller service-worker assets
from the installed packages into `public/`.

For a production build:

```sh
npm run build
NODE_ENV=production npm start
```

Run production behind a single trusted HTTPS reverse proxy and set a strong
`SESSION_SECRET` in the process environment. The server listens on loopback and
trusts the first proxy hop so production cookies are marked `Secure`; do not
expose the app directly over an untrusted connection.

## Features

- SQLite-backed accounts and chat history
- Bcrypt password hashing and HTTP-only, same-site session cookies
- Account signup, login, logout, and password changes
- Authenticated WebSocket chat with presence, timestamps, and persisted history
- Server-enforced admin role checks, activity counts, user listing, ban, and unban
- Scramjet v2.1 browser controller with URL/search navigation, browser history
  controls, and a required Wisp egress policy
- Responsive blue-and-white interface using the provided mascot

The initial administrator credentials are supplied only through environment
variables. Change the initial password before making an instance available to
other users.

## Attribution

This project was built from the React Scramjet starter in the
[Scramjet templates repository](https://github.com/testerthegamerxd/scramjet-templates).
Scramjet, its controller, and Epoxy are installed from MercuryWorkshop and use
the AGPL-3.0-only license; comply with its terms when deploying or distributing
this application.
