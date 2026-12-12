Now Playing for SoundCloud & Discord | Source and verification | 1.1.1
=======================================================================

This is the readable source snapshot, not the file to upload to AMO.
The add-on is plain JavaScript, HTML, SVG, CSS and JSON; no generated or
minified code, third-party libraries, remote scripts or build chain.
The separately distributed Windows companion is also readable source.
It requires Node.js and the local Discord desktop application.

Directory map
-------------
- extension/          Firefox add-on. Its CONTENTS form the AMO ZIP.
- extension/artwork.js  Shared validation used by the browser and the helper.
- windows/            Node.js native host, registration and removal scripts.
- tests/              Node built-in test runner, no Firefox or credentials needed.
- docs/HELPER*.txt          English and Russian Windows installation, privacy and removal.
- package.py           Optional reproducible packager; Python 3.10+ standard library.

Build / verify
--------------
Run from this directory. Use a fresh checkout without a dist folder. Use a current Node.js LTS release; no npm install.
The optional packaging step creates a new dist folder.

    node --test tests/extension.test.cjs tests/host.test.cjs
    python package.py

The AMO archive has manifest.json and LICENSE at its root. Both archives include the MIT notice. Only submit that archive
in the add-on package field. Nothing under windows/ or tests/ belongs in
the AMO package. The helper archive includes the shared validator at the
relative path expected by windows/host.cjs. Keep it with the Windows files.
The companion archive, or a public source ZIP with the helper, must be available to reviewers and users separately.

Review on Windows
-----------------
1. Review docs/HELPER-EN.txt for the per-user Native Messaging registration and
   the public Discord application ID. No developer-provided account, secrets,
   paid plan, special private keys or access to a private repo are needed.
2. Load extension/manifest.json as a temporary add-on for development, or
   use the signed submission build. Do not load both copies at once.
3. Open a regular tab at https://soundcloud.com/, after loading the add-on.
   Play a public track with sound. No session starts without clicking Share.
   Click Share on Discord and check the activity in signed-in Discord desktop.
   Switch tracks. Cover artwork can be omitted. Pause and verify clearing.
   Stop sharing and confirm that new playback does not re-enable sharing.
4. The add-on refuses private windows, non-matching sites, and muted or
   inaudible playback. No history access, cookie reads or telemetry.
5. The helper registration is separate from the add-on and can be removed
   using windows/unregister.ps1. See docs/HELPER-EN.txt for details.

Version 1.1.1 keeps the native protocol and compatibility with the working
1.1.0 helper. Changes are localized UI, explicit transfer and helper disclosures,
and handling of a Stop click during polling. Mock tests do not establish that
a real Discord client will always render artwork or prove AMO approval.
