# Verification and handover

## Repeatable checks

Run in the project root. The integration suite needs MongoDB on localhost. It uses a unique temporary database and removes only that database. It does not load backend/.env. For a different local port set TEST_MONGODB_URI to mongodb://127.0.0.1:PORT/mailora_test.

```powershell
npm ci
npm test
npm run test:db
npm run build
npm audit
```

The unit suite checks screening, evidence selection, web preview parsing, public IP policy, mail composition, token encryption, MIME parsing, history pagination, OAuth state, PKCE and Gemini request handling. The integration suite checks the Express endpoints, MongoDB writes, queue, automatic replies, approval, duplicate races, ambiguous delivery, pause behavior and legacy import. Google and Gemini responses in these checks are simulated.

## Company acceptance

Use only accounts the company controls. Run in a fresh test installation or a dedicated test mailbox. No external customers should be connected during acceptance.

1. Confirm the setup token is needed and a second owner cannot register. Sign out and sign back in. Check that switching theme and navigating on a phone work.
2. Add one company fact such as “Our workshop opens at 9 am from Monday to Friday.” Use a synthetic demo message asking for hours. Generate a draft. Confirm the selected words, source and language. Approve it. No send control should be available for a demo.
3. Preview one authorized public page. Remove irrelevant text and approve it. Refresh the source, change it, and confirm the next draft uses current facts. Try an unknown question and check that nothing is invented or sent.
4. Connect a company test Gmail account. Check account identity, first sync and previous mail. Verify that old mail stays manual. Add another test address only if required and check the mailbox filter.
5. Enable Use in automation, then AI drafts. From a different account send a new message with the subject Opening hours and a short question. Wait for the next sync, then inspect Needs review. Edit, approve and send only if the recipient is yours. Confirm receipt, subject, text, thread and Sent history in both Gmail and Mailora.
6. Set the automatic limit to 1. Enable Auto reply and confirm. From a verified external test inbox, send a brand-new thread asking exactly “When are you open?” The new message must be directly addressed, pass DMARC and have no attachment, prior replies or risky content. Confirm a single sent reply matching approved text. If held, inspect the reason in the conversation. Do not disable safeguards to force a test.
7. Send a refund request, a fake newsletter and a fake OTP using synthetic content. Verify review or filtering. Check that repeated syncs do not duplicate a reply. Pause and send another inquiry. It must stay manual.
8. Disconnect the test account and check Google access. Verify backups, access handover, HTTPS, time synchronization, Google approval requirements, provider terms and alert handling before a customer pilot.

## Build verification scope

Development checks used a temporary local MongoDB server and a Chromium browser with synthetic data. Live Gmail OAuth, external Gemini generation, publicly hosted page download, customer delivery, Windows batch execution and cloud Docker deployment require a company environment. These have not been certified by these automated tests. No external security audit or load test is included.
