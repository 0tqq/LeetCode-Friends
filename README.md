# LeetCode Friends

See which of your friends solved the LeetCode problem you're looking at, read their code, and climb a friends-only leaderboard. A small virtual coding pet lives in the corner of the page and opens the panel.

Free to use: a Chrome-family extension plus a free Supabase database. Your solutions are visible **only to friends you accept**.

![LeetCode Friends panel](docs/screenshots/01-panel.png)

---

## Install (about 2 minutes)

You don't need any keys or setup. The project settings are already in the download.

### 1. How to Download

On this page click the green **Code** button, then **Download ZIP**, and unzip it somewhere you won't delete (for example `Documents/leetcode-friends`).

> **Careful with the folder:** GitHub's zip often unzips into a folder inside a folder, like `LeetCode-Friends-main/LeetCode-Friends-main/`. You need the folder that **directly contains `manifest.json`**. If you pick the outer one, Chrome says *"Manifest file is missing or unreadable"*.

### 2. Load it into your browser

Works in Chrome, Brave and Edge.

1. Open `chrome://extensions` (Brave: `brave://extensions`, Edge: `edge://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the folder that contains `manifest.json`.
4. Optional: click the puzzle-piece icon in the toolbar and pin **LeetCode Friends**.

![Load unpacked in chrome://extensions](docs/screenshots/02-load-unpacked.png)

> Don't move or delete the folder afterwards. Chrome runs the extension from it. To update later, replace the folder's contents with the new download and click the reload icon on the extensions page.

### 3. Open LeetCode

Go to [leetcode.com](https://leetcode.com) and **reload any tab that was already open**. You'll see the pet (and a 👥 badge) in the bottom-right corner.

---

## First-time setup in the extension

### Create your account

1. Click the pet or the 👥 button to open the panel.
2. Choose **Create an account** and enter an email, a password (8+ characters) and a **username**.
3. Use the name you go by on LeetCode so your friends recognise you.

![Create your account](docs/screenshots/03-create-account.png)

- The email isn't verified and no email is sent, so **remember your password**. There is no reset screen.
- **Your username is permanent.** Choose carefully; it can't be changed later.
- Signing in on another computer uses the same email and password.

### Add friends

1. In the panel, click **Manage friends**.
2. Type a friend's **username** and click **Send request**.
3. They see it in their own panel (a dot appears on the button) and click **Accept**.

Your friend has to create their account first. Until you're both friends, you can't see each other's solutions.

![Add a friend](docs/screenshots/04-add-friend.png)

### Share your solutions

- **Auto-share:** when a submission is **Accepted**, your code is uploaded and a green toast appears. Only Accepted solutions are saved.
- **Sync past solutions:** uploads everything you've already solved (one time; you can stop and resume).
- **Share my solution:** uploads whatever is in your editor right now.

---

## What you can do

| Feature | Where |
|---|---|
| **This problem**: who solved it, with their code (blurred until you click, as a spoiler guard) | 👥 panel, first tab |
| **Recent**: everyone's latest solutions, newest first | 👥 panel, second tab |
| **Leaderboard**: Overall, This week, Contest rating | 👥 panel, 🏆 tab |
| **Friend badges** on the problem list: pictures of friends who solved each problem | `leetcode.com/problemset/` |
| **Activity dots**: green = online now, amber = active in the last 3 hours | next to pictures |
| **Profile picture and privacy options** | extension icon, **Settings** |

![Leaderboard](docs/screenshots/05-leaderboard.png)
![Friend badges on the problem list](docs/screenshots/06-problemset-badges.png)

### Using the panel

- Click the pet to open the panel. **Click anywhere outside it** (or the ✕) to close it.
- Drag the pet anywhere on the screen to move it.
- Click a friend's badge on the problem list to see everyone who solved that problem.

### Settings

Click the extension icon, then **Settings**:
- Set a **profile picture** (PNG, JPG, WebP, GIF, AVIF or BMP, up to 10 MB; it is resized automatically).
- Untick **Show my activity** to hide when you're online.
- Untick **Show my LeetCode contest rating** to stay off the contest leaderboard.

![Settings page](docs/screenshots/07-settings.png)

---

## Troubleshooting

| Problem | Fix |
|---|---|
| *Manifest file is missing or unreadable* | You picked the wrong folder. Choose the one that directly contains `manifest.json`. |
| No pet or 👥 button on LeetCode | Reload the LeetCode tab. If it's still missing, click the reload icon on `chrome://extensions` and reload the tab again. |
| Panel says *Sign in to the extension first* | Open the panel and sign in or create an account. |
| *That username is already taken* | Someone has it. Choose another one, or sign in if it's your own earlier account. |
| *Couldn't reach Supabase* | Check your internet. Free Supabase projects pause after about a week of no use; ask the host to click **Restore** in the dashboard. |
| Friend requests say *No one has that username yet* | Your friend needs to create an account in the extension first. Check the spelling. |
| I forgot my password | There's no reset screen. Create a new account, or ask the host to delete your old one in Supabase. |
| Typing doesn't work in the sign-in or friend box | Reload the LeetCode tab. The boxes load inside the extension. If it still fails, use **Open sign-in in a new tab** under the sign-in card. |

---

## Privacy

- Solutions, activity and contest rating are readable **only by you and friends you've accepted**. This is enforced by the database, not just the panel.
- The extension stores your email (for sign-in), your username, an optional profile picture, the code of your **Accepted** solutions, a last-active time, and your friends list.
- It records no browsing history and no page contents.
- Removing a friend ends their access immediately. Anything they've already viewed stays with them.
- The project keys inside the download are **publishable** keys, which are meant to be public. They can't read or write anything without a signed-in account.

Full details: [PRIVACY.md](PRIVACY.md).

---

## For the person hosting it (one-time setup)

Only needed if you're running your own copy with your own database. Friends who just install the extension can skip this.

1. Create a free project at [supabase.com](https://supabase.com).
2. **SQL Editor, New query**: paste `supabase.sql` and click **Run**. Running it again is safe.
3. **Authentication, Sign In / Providers, Email**: make sure Email is enabled and turn **Confirm email OFF**. The extension doesn't have an email-confirmation step.
4. Copy your **Project URL** (base only, like `https://xxxx.supabase.co`) and your **publishable key** (`sb_publishable_...`) into `config.js`.
5. **Never** put a `service_role` or `sb_secret_` key anywhere in the extension or the repository.
6. In **Database, Tables**, check that Row Level Security is enabled on `solutions`, `presence`, `contest_stats`, `profiles` and `friend_links`.
7. Keep signups open so friends can join. If strangers start signing up, enable rate limits or CAPTCHA in **Authentication**.

**Moving over from an older version (1.7.3 or earlier):** old solutions were stored under free-text names. Everyone creates an account, then you edit and run `migrate_legacy_names.sql` in the Supabase SQL editor to attach each old name to its new username. It's safe to run again as more friends sign up.

---

## Notes

- You must be logged in to LeetCode for **Sync** and **Auto-share** to work.
- Sync and auto-share use LeetCode's unofficial endpoints. If those change, the manual **Share my solution** button still works.
- After updating or editing the extension, click reload on `chrome://extensions` **and reload your open LeetCode tabs**. Tabs opened before the update don't get the new scripts.
- Installed this way (Load unpacked), the extension doesn't update itself. Download the new version and replace the folder.
