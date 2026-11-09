# Development network policy

`npm run dev`, `npm run dev:studio`, `npm run preview` and
`npm run preview:studio` bind 127.0.0.1 by default. Only exact localhost,
127.0.0.1 and [::1] Host values are accepted. Cross-origin requests are limited
to those loopback origins on ports 3000, 3100, 3101, 4173 and 5173.
Requests with unlisted origins (including `null`) receive 403, not just missing
CORS headers. Requests without Origin still require an approved Host.

For intentional LAN access, select a specific workstation interface address:

```sh
DEV_REMOTE=true DEV_BIND_HOST=192.168.1.20 DEV_ALLOWED_HOSTS=192.168.1.20 DEV_ALLOWED_ORIGINS=http://192.168.1.20:3000 npm run dev
```

Replace the address/port with your actual LAN values. Preview and Studio use the
same variables; include their actual origin ports. Extra hosts/origins require
DEV_REMOTE=true even if using a loopback-bound authenticated tunnel. Tunnel
hostnames must be exact, e.g. `workspace-3000.app.github.dev`; parent-domain
wildcards are forbidden. Never expose Firebase emulators to a LAN/public tunnel.
These variables are read from the launching process, not client VITE_* secrets.
Do not use `--host` overrides; inconsistent binding overrides fail startup.
Unspecified-address binding (`0.0.0.0`/`::`) is intentionally unsupported.

Prefer USB Android testing: `npm run studio:android:connect` retains adb reverse
for 3100, 3101, 9099 and 8080. Open http://127.0.0.1:3100 (dev) or :3101 (built
PWA) on the device; no remote opt-in is needed. LAN HTTP is not a secure context,
so service workers and other secure-context features may require USB loopback
or an explicitly approved HTTPS tunnel. No physical device is required for the
synthetic adb-command regression test; actual device verification is separate.

The policy also guards development Express middleware mode, before API routes.
Production Express binding and dedicated staging launchers are unchanged.
Vite preview is for local inspection, not production hosting. Allowlisting does
not provide authentication: opt in only on trusted networks/tunnels.
