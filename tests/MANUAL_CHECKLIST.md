# Live check with three real accounts (A, B, C), about 15 minutes

Setup: run `supabase.sql`, turn **Confirm email OFF** in Supabase Auth, load the extension in three browser profiles.

1. **Accounts**: in each profile open 👥, choose *Create an account*, enter an email, a password and a username. Expect the bar to show your username.
   - Negative: register a second account with a username that exists (any capitalisation): "That username is already taken", and you stay signed in so you can pick another. Wrong password on sign-in: "Wrong email or password".
   - Sign out, then check Recent / This problem show nothing and ask you to sign in.
2. **Request + accept**: A: Manage friends, enter B's username, Send request. B's 👥 button shows a yellow dot; B opens Manage friends and clicks Accept. Both bars say "1 friend".
3. **Authorized**: A and B each share a solution to the same problem. Each sees the other's code, in This problem, Recent, Leaderboard and the problemset badges.
4. **Unauthorized**: C (no friends) sees none of it, only C's own data everywhere.
5. **Direct database request** (use C's access token from DevTools, Application, Extension storage, `lcfSession`):
   - `curl "$URL/rest/v1/solutions?select=*" -H "apikey: $KEY"` returns *permission denied*.
   - Same with `-H "Authorization: Bearer $C_TOKEN"` returns only C's rows; adding `&username=eq.B` returns `[]`.
6. **Removal**: A removes B. Both lose each other immediately (refresh the panel).
7. **Newly added**: C sends a request to A; A accepts; A and C see each other, C still cannot see B.
8. **Decline**: B sends a request to C; C declines. B sees nothing; B asking again changes nothing for C.
9. **Impersonation**: in C's console, POST a row `{"slug":"x","username":"B","code":"hi"}` with C's token. It is stored as owned by C and named C.
