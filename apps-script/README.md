# NoCrickets onboarding submission rollout

The public forms and Apps Script v1.7.2 use the same Turnstile workflow. Coordinate the Apps Script deployment with the Coolify onboarding redeploy. Keep Apps Script source outside the public onboarding directory.

1. In `NoCricket_Onboarding Submissions`, open **Project Settings** and add these **Script properties**:
   - `TURNSTILE_SECRET_KEY` with the secret key for the NoCrickets Onboarding widget. Keep it out of the repository and the chat.
   - `ONBOARDING_SHEET_ID` with the ID of the existing spreadsheet, the part of its URL between `/d/` and `/edit`. Its destination tab must be named `Sheet1`.
2. Replace the old onboarding script with `nocrickets_onboarding_submission_v1.7.gs`. Save the project. From **Manage deployments**, edit the existing web app and deploy a **New version** so the form keeps its existing endpoint. Keep **Execute as** and **Who has access** at their existing settings. Complete any Google authorization prompts in the owner account.
3. Redeploy the **onboarding** service in Coolify with the matching form changes. The widget is restricted to `onboarding.nocrickets.co`.
4. With Alan's approval, send one clearly labeled sample submission. Verify the confirmation, one row in `Sheet1`, and one email to `hello@nocrickets.co` containing a readable `onboarding.pdf` and parseable `bot-config.json`. Review the `Backup status` column for delivery failures. A saved row remains a successful submission if the backup email fails.

Both forms offer a local JSON download when the save cannot be confirmed. Verification keys are excluded from the download and backup email.

The forms display a short diagnostic code on failure. `BROWSER-CHECK` and `TOKEN-REJECTED` indicate verification failures. `GOOGLE-REQUEST` or `GOOGLE-REPLY` means the form could not confirm the result. `FORM-DATA`, `VERIFY-SERVICE`, `SHEET-OPEN`, `SHEET-WRITE`, and `ROW-CHECK` identify the server step that stopped. The codes exclude customer answers and raw error messages.
