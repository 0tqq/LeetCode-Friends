# LeetCode Friends: Privacy Policy

_Last updated: 2026-11-28_

LeetCode Friends is a small extension for a private group of friends. It shows which members of the group solved the LeetCode problem you are viewing, and lets you read each other's solutions.

## What the extension collects
- Your account (v1.8.1): the email address and password you register with (handled by Supabase Auth; the password is stored only as a hash and is never visible to the developer in plain text) and the username you choose, which other members see.
- Your **friends list** (v1.8.1): the usernames you send friend requests to, accept, or are friends with. It is used only to decide who may see whose data. Other members cannot read it, except that a person you send a request to sees that you asked.
- Optionally, a profile picture you choose, resized to a small image (about 256px) before it is stored.
- Your activity status: the time you were last active on leetcode.com (detected from a click, key press, scroll or touch, or an Accepted submission), at most once every couple of minutes. It records no URLs, problem names or page content, and is visible to other members of the group.
- For each LeetCode problem you share (automatically when a submission is Accepted, or when you click a Share/Sync button): the problem's URL name, the programming language, the source code of your accepted solution, and a timestamp.

The extension reads your LeetCode submissions only from LeetCode pages you are logged in to, and only to upload them as described above.

## Where it goes
The data above is sent to a database (Supabase) operated by the extension's developer, and is visible only to you and to members you have accepted as friends in the extension. People you are not connected with cannot read it, even with direct access to the database. It is not sold, shared with advertisers, or used for analytics or tracking.

## What stays on your device
Your display name and settings are stored in your browser's extension storage, as is your profile picture and a short-lived cache of your friends' pictures.

## Your choices
- Turn off auto-sharing in the extension's settings.
- Remove a friend in the extension's friend manager: their access to your data ends immediately. Anything a friend already copied or viewed stays with them.
- Untick "Show my activity" in the extension's settings: your activity row is deleted and no further activity is recorded.
- Uninstall the extension at any time.
- Sign out in the 👥 panel to remove your session from that browser.
- To have your account and shared solutions deleted, contact the developer: **[your email here]**.

## Contact
**[your email here]**

## Contest rating (v1.6)

If **Show my LeetCode contest rating on the leaderboard** is ticked (default), the extension reads your own contest rating, contests attended, global rank and top % from LeetCode while you are signed in (at most every 6 hours) and stores those four numbers next to your display name in your group's Supabase table. Untick the setting to stop and to delete your row.
