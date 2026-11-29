# Publishing LeetCode Friends on the Chrome Web Store (Unlisted)

I can't submit this for you: it needs your Google account and the one-time registration fee. Everything below is ready to copy-paste.

## 0. Before you zip
1. Open `config.js` and fill in `supabaseUrl` and `supabaseKey` (publishable key). Friends then create an account (email, password, username) in the 👥 panel. In Supabase, turn off “Confirm email” first.
2. Zip the **contents** of the folder so that `manifest.json` is at the top level of the zip (not inside a subfolder).
   Include: manifest.json, background.js, content.js, inject.js, pet.js, pet.css, config.js, options.html, options.js, panel.css, icon16.png, icon48.png, icon128.png.
   Leave out too: tests/, migrate_legacy_names.sql.
   Leave out: README.md, STORE_LISTING.md, PRIVACY.md, supabase.sql.

## 1. Developer account
Go to https://chrome.google.com/webstore/devconsole and register (one-time fee, about $5).

## 2. Host the privacy policy
The store requires a privacy policy URL because the extension handles user content. Put `PRIVACY.md` (fill in your email) on a public page, for example a GitHub Pages site or a public GitHub repo/gist, and copy its URL.

## 3. Upload and fill the listing
**Add new item** → upload the zip. Then:

**Store listing**
- Name: LeetCode Friends
- Summary (max 132 chars): See which of your friends solved the LeetCode problem you're on, and read their solutions.
- Description:
  > LeetCode Friends is a tiny companion for a private group of friends. Open any LeetCode problem and see how many of your friends solved it, with their code one click away (blurred until you reveal it, so no accidental spoilers).
  >
  > • Auto-shares your solution when a submission is Accepted (can be turned off)
  > • "Sync past solutions" uploads your history in one go
  > • Spoiler-safe: code stays blurred until you click
  > • Friends-only: you only see solutions from friends you add in the extension (friend requests)
  >
  > Built for a small friend group. Requires access to the group's database (built in).
- Category: Developer Tools (or Education)
- Language: English
- Icon: icon128.png
- Screenshot (required, 1280x800 or 640x400): take one of the 👥 panel open on a LeetCode problem.

**Privacy**
- Single purpose: Show which friends solved the current LeetCode problem and display their shared solutions.
- Permission justifications:
  - `storage`: saves your settings, sign-in session and cached pictures.
  - Host access `https://*.supabase.co/*`: reads and writes shared solutions in the group's Supabase database.
  - Content scripts on `https://leetcode.com/problems/*`: shows the friends panel, reads your editor code when you share, and detects an Accepted submission to share it automatically.
- Remote code: No, I am not using remote code.
- Data usage: declare that it handles the user's solution code (website content), their LeetCode username and their friends list (used only for access control). Tick the certifications that it isn't sold, isn't used for unrelated purposes, and isn't used for creditworthiness/lending.
- Privacy policy URL: the URL from step 2.

**Distribution**
- Visibility: **Unlisted** (only people with the link can find and install it).
- Regions: all.

## 4. Submit for review
Reviews can take a few days or longer for a new developer. When approved, copy the store link and send it to your friends. They click **Add to Chrome**, set their name, and are done. Updates reach everyone automatically when you upload a new version (bump `"version"` in manifest.json each time).

## Heads-up
- "Unlisted" is not "private," but since v1.8.1 the key inside the package cannot read or write anything by itself: a person must have an account and be accepted as a friend to see that person's data. Strangers who install it can create an account but only see their own data. Anyone can register, so to limit sign-ups turn on CAPTCHA in Supabase Auth (or disable sign-ups once everyone has registered).
- Brave also installs Chrome Web Store extensions, so the same link works for friends on Brave.
- Reviewers may look closely at the page-level script (inject.js) and the "auto-share" feature. The justifications above explain both.
