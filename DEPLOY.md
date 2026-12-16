# Planner authenticated preview
Sign in with Google, paste your private register URL when prompted. Access token held in memory only. No private records in repository. Requires Sheets API and OAuth test user. Refresh on focus and manually. Writes re-read the target row before atomic batch update, but Sheets has no compare-and-swap: concurrent writes can still race. Avoid simultaneous edits. Offline writes and caching are not implemented. Live OAuth and end-to-end testing required before production use.

## Google access troubleshooting (v6)
- Use Chrome directly, not an embedded app browser. The OAuth Web client must allow the JavaScript origin `https://bitsandgigas.github.io` (no repository path).
- In the same Google Cloud project as the OAuth client, enable the Google Sheets API: https://console.cloud.google.com/apis/library/sheets.googleapis.com
- If the consent screen is in testing, add the Google account as a test user. Sign in with the account that has Writer/Editor access to the private register. Grant the requested spreadsheets scope. This scope grants access to spreadsheets that account can access; no additional Drive scope is requested, and the app targets only the selected spreadsheet.
- The sheet remains private. Only the sheet ID is stored locally; the access token and register contents stay in memory. No Google secret or data is stored in GitHub. Sign out clears the token and task display and revokes the token; Change sheet lets you replace the saved ID.
- A disabled API, insufficient OAuth scope, inaccessible sheet, blocked popup, and expired session now have separate recovery messages when Google supplies the relevant error reason. Successful connection means the register was actually read.
- To update an installed PWA, open it online, close it, and reopen it; the shell cache is now v6.

Release check: the new deployment shows a Change sheet button in the header. If it is absent, GitHub Pages has not yet published v6 or the browser still has the prior shell.
