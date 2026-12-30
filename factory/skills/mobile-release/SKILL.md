---
name: mobile-release
description: How the mobile app is released through EAS, over the air or through the stores, and what goes wrong silently. Use when touching app.json, eas.json, fingerprint.config.js, the ota scripts or mobile.yml.
---

# Mobile release

This runs on GitHub only. On GitLab the app is checked, but nothing publishes it.

The release compares the native fingerprint of the merged code with the builds on the `production` channel
(`scripts/ota-precheck.sh`):

- **Same fingerprint**: `otaVersion.json` goes up and an update goes to the first share of the devices
  (`ci.mobile.rollout_percent`). After the watch it opens to everyone, or is taken back.
- **Different fingerprint**: the version in `app.json` goes up and EAS builds and submits to both stores.
- **No answer**: the release stops. A check that cannot answer never counts as a yes.

## Silent failures
- An update with a fingerprint no build has reaches nobody and still reports success.
- `eas update` reads only the EAS environment, never `eas.json` or `.env`. A missing `EXPO_PUBLIC_API_URL`
  ships an app that calls nothing; `scripts/ota-verify-bundle.sh` looks for the address in the bundle.
- A variable marked secret resolves to nothing outside the EAS builder. `EXPO_PUBLIC_*` values are public by
  nature: mark them plain text.
- `fingerprint.config.js` leaves out the version and the npm scripts. Without that, every version bump cuts the
  installed apps off from updates.

## By hand
`mobile.yml` runs `build`, `submit`, `update` or `rollback`. `make <project>-ota-precheck` prints the runtime hash
that `rollback` needs. Agents never dispatch it.
