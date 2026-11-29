# LeetCode Friends

Open a LeetCode problem → see which friends solved it, and read their code.
Free: Chrome/Brave extension + Supabase free tier.

## One-time setup (you, ~5 min)

1. Create a free project at https://supabase.com.
2. **SQL Editor → New query** → paste `supabase.sql` → **Run**. Re-running is safe (it adds, in order: `submission_id` v1.1, an index v1.3, a picture-size guard v1.4, `presence` v1.5, `contest_stats` v1.6 and **friends-only privacy v1.8.1**).
   - ⚠️ **v1.8.1 removes all anonymous access.** Extension versions older than 1.8.1 stop working once you run it (by design). Ship 1.8.1 to your friends first or right after.
3. **Authentication → Sign In / Providers → Email**: make sure the Email provider is enabled and turn **“Confirm email” OFF** (friends create accounts inside the extension and are signed in straight away; no email is sent). Anonymous sign-ins are **not** needed any more.
4. Nothing else to deploy: v1.8.1 uses no Edge Function and no service-role key. (If you deployed `verify-identity` during an earlier draft, you can delete it in Dashboard → Edge Functions.)
5. Copy your **Project URL** (base only, e.g. `https://xxxx.supabase.co`) and your **publishable key** (`sb_publishable_...`).
6. Paste both into **`config.js`** (top of the file).

## Install (everyone, ~1 min)

Either:
- **Zip:** unzip somewhere permanent → `chrome://extensions` (or `brave://extensions`) → Developer mode → Load unpacked → pick the folder.
- **Web Store (optional):** see `STORE_LISTING.md` to publish it unlisted; friends then install with one click.

Then open leetcode.com, click 👥 and **create an account** (email, password, username; see “Privacy (v1.8.1)” below). Optionally set a profile picture in the extension's settings.

## Use

- On any leetcode.com page a blue **👥** button appears bottom-right (on a problem page, N = friends who shared it). The panel has two tabs:
  - **This problem**: who solved it, with their code.
  - **Recent**: the latest solutions from everyone, newest first: profile picture, name, problem (with difficulty), language and date/time. **View code** shows the full solution. Problem names and difficulty come from LeetCode's problem list; if that can't be read, the name is taken from the URL and no difficulty is shown.
- **Problemset badges:** on `leetcode.com/problemset/`, each problem row shows the pictures of friends who solved it (up to 4, or 3 plus a **+N** chip). Hover a picture for the name; click the badge for the full list. Pictures are shrunk to small thumbnails and cached for a few hours, the solved-by map is cached for 2 minutes, and nothing is fetched on other pages. Friends without a picture show a coloured initial.
- **Profile picture:** pick any PNG, JPG, WebP, GIF, AVIF or BMP up to **10 MB** (was 2 MB). It is centre-cropped, resized to at most 256px and compressed to roughly 10-40 KB, so it saves instantly and stays light in the database. Saving also updates the picture on all your already-shared solutions. Pictures saved by older versions keep working. (The old 2 MB check wasn't the real limit: browser sync storage allows only ~8 KB per item.) The picture is now kept in local extension storage; on another device, re-pick it once.
- **Activity dots:** a **green** dot means online (active in the last 5 minutes), an **amber** dot means recently active (within 3 hours); older activity shows no dot, only text. Hover any picture to see "Online now" or "Last active 2d ago". The panel has a **Friends** strip (who's online, most recent first). Dots update about every 30 seconds without reloading, and only while the panel or the problemset badges are on screen and the tab is visible.
  - *What counts as activity:* a real click, keypress, scroll or touch on leetcode.com, or an Accepted submission. At most one tiny write every ~2 minutes, and the time is stamped by the database, not your clock. Nothing about *which* problem or page is stored.
  - *Opt out:* untick **Show my activity** in the extension's settings. Your row is deleted and nothing further is written; you still see everyone else.
- Code is blurred until you click it (spoiler guard).
- **Auto-share:** when a submission is **Accepted**, your code is uploaded and a green toast appears. Only Accepted verdicts are saved (never Wrong Answer, TLE, errors or Run Code), and each LeetCode submission is stored once. Two detectors run side by side: one watches LeetCode's network calls, the other checks your submission list after you press Submit (so it still works if LeetCode changes how it reports results).
- **Sync past solutions:** uploads your whole solved history once (skips what's already shared; Stop/resume any time).
- **Share my solution:** uploads whatever is in your editor right now.
- **Leaderboard** (🏆 tab, v1.6): switch between three rankings. Your row is highlighted and the header says where you stand.
  - **Overall**: friends ranked by total unique problems shared (profile picture, count, progress bar, last solved). Ties share a rank.
  - **This week**: unique problems shared since Monday 00:00 (your local time), with a 7-day mini chart (Mon-Sun) and last-solved time. Friends with 0 this week are listed unranked at the bottom.
  - **Contest**: ranked by LeetCode contest rating, with contests attended, global rank and top %. Each friend's own extension reads *their own* rating from LeetCode (about every 6 hours) and saves it; friends who have never taken part in a contest, haven't updated the extension, or unticked **Show my LeetCode contest rating** show under "No contest data". Nothing is estimated.
  - Counts come from the solutions you've shared/synced (the same data as everywhere else), so they refresh within a minute of anyone sharing, and immediately after you share or sync. Note that the weekly count uses each solution's saved time, so re-sharing an old problem again this week counts it for this week.
- The panel refreshes every minute while open (activity dots every 30 seconds).

## Privacy (v1.8.1): friends-only solutions

You can read someone's solutions, presence and contest rating only if you and they are **friends in the extension**. This is enforced by the database (Row Level Security), not just the panel: a direct request with the Supabase key returns nothing for people you aren't friends with.

**How it works**
1. **Create an account (once).** Click 👥 → *Create an account*: email, password (8+ characters) and a **username**. Use the name you go by on LeetCode so friends recognise you. The username is unique and permanent. Sign in on other computers with the same email and password; **Sign out** is in the 👥 panel.
2. **Add friends.** Click 👥 → **Manage friends**, type a friend's *username* and **Send request**. They see it in their own 👥 panel (a yellow dot appears on the button) and click **Accept** or **Decline**. If you each ask the other, that counts as accepting. Requests only work for usernames that already exist, so your friend creates their account first.
3. **Remove a friend** (or cancel a request) in the same place. Access ends immediately for both of you.

**Rules**
- Only the person a request is addressed to can accept it, so nobody can make themselves someone's friend.
- A declined request is not revealed to the sender (asking again is silently ignored).
- You can send 20 requests per hour and have 50 waiting at a time.
- Your friends list isn't readable by anyone else. Deleting an account in Supabase also deletes its friendships and solutions, so a re-used username never inherits old friends.
- Forgot a password? There is no reset screen. In Supabase: Authentication → Users → the user → send password recovery, or delete the user and register again.

**Moving from ≤1.7.3 (old data keeps working):** old solutions were stored under whatever name each friend typed, and nobody can claim them automatically (otherwise anyone could grab a name). Instead:
1. Everyone creates an account. Run `supabase.sql` first, then friends register.
2. Open `migrate_legacy_names.sql` in the Supabase SQL editor, fill in the list of `old name → new username` (e.g. `'Alex' → 'alex_lc'`), and run it. It attaches the old solutions, presence and contest rows to the right accounts, and it is safe to run again later as more friends sign up.
3. Old names with no account yet stay hidden; the script's last part lists them. Nothing is deleted.
Everyone re-adds their friends once.

**Limits you should know about:** an account proves "this is the same person who made the account", not that the person owns that LeetCode profile. A friend could type any username, or upload code that isn't really theirs. With ~10 friends you know personally this is a trust matter, not a technical one.

## Notes

- You must be logged in to LeetCode for sync/auto-share.
- Sync/auto-share use LeetCode's undocumented endpoints; if they change, the manual Share button still works.
- The publishable key is safe to ship: since v1.8.1 it can no longer read or write anything on its own (every request needs a signed-in account with a username).
- Supabase free projects pause after ~1 week of inactivity (click Restore).
- After updating or editing the extension, hit the reload icon on the extensions page **and reload your open LeetCode tabs** (tabs opened before the update don't get the new scripts).
