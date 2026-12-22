Mailora 1.0
Self-hosted Gmail automation for one company. One owner manages several Gmail inboxes, approves company information and chooses how Gemini replies to customers. Each client runs a separate installation with its own server, database and Google credentials. There is no shared vendor login or platform administrator.

Quick start · Company knowledge · Reply rules · Bulk send · Troubleshooting · Deployment

This guide covers the Auto Reply Update with To reply and Bulk send. Some older help text describes a first-message-only policy. The updated worker can also answer verified follow-ups.
Before sending live mail
Start with a demo. Auto reply can send without individual approval. Bulk send has a separate queue and can continue while automatic replies are paused.

Quick start
Use Node.js 22.14+ or 24, npm and a running MongoDB server. Run commands from the project root containing package.json, backend and frontend. The [Sinhala walkthrough](START-HERE.html) covers the original installation.
Existing installation
Keep your current backend/.env, database and encryption key. To start an existing development installation, run npm run dev.

If you still need to install the separate Auto Reply Update, pause replies, check the bulk queue and stop the server. Back up the installation. Replace only ai.js, worker.js and gmail.js in backend/src/ with the matching update files. Keep the existing Bulk send and To reply code. Copy tests/reply-flow.js into tests/ if you want to run the updated test suite. Restart and test before enabling live replies.
Fresh installation
1. Use a clean project copy. Check that backend/.env is absent and that backend/.env.example contains no real credentials. Leave the setup token, encryption key and generated database password fields empty in the template.
2. Start MongoDB. The usual local URI is mongodb://127.0.0.1:27017/mailora.
3. On Windows, run Start-Windows.cmd or run these commands in PowerShell.
npm ci
npm run setup
npm run dev
4. Open http://localhost:5173. Copy SETUP_TOKEN from backend/.env into the setup form and create the owner account. Use a password of at least 12 characters and at most 72 bytes.
5. The owner login email and the connected Gmail address can differ. The owner signs in to Mailora and chooses the Gmail accounts to connect under Mailboxes.
Setup generates installation secrets once. It leaves an existing backend/.env unchanged. If a setup token is missing on a new installation, check the file privately before proceeding. Never share it in chat or screenshots.
Connect Gmail and Gemini
1. In the company's Google Cloud project, enable Gmail API. Configure the consent screen, audience, test users if needed, and the gmail.readonly and gmail.send scopes. Create a Web application OAuth client.
2. Copy the exact redirect URI from Mailboxes → Connection settings into that client's authorized redirect URIs. Development uses http://localhost:5173/api/gmail/callback with no company ID or trailing slash. See Google's OAuth setup guide.
3. In backend/.env, set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from that client. Set GEMINI_API_KEY to the company's Gemini key. Keep these values on the server.
4. Choose a model available to the project that supports generateContent with structured JSON. Stop the server with Ctrl+C, restart it and confirm the active model in Mailboxes → Connection settings.
5. Select Connect Gmail, sign in to the intended mailbox and grant both permissions. Check Last sync. Reconnecting switches automation off for that address until you enable it again.
Setting	Meaning
APP_ORIGIN	http://localhost:5173 in development. Use the exact browser origin without a trailing slash.
PORT	The API defaults to 4000. The development proxy targets 127.0.0.1:4000.
MONGODB_URI	Connection string for this company's database.
SETUP_TOKEN	Private first-install token. Keep it in the server configuration after setup.
ENCRYPTION_KEY	Installation-specific 64-character hex key for Gmail refresh tokens. Preserve it during updates and restores.
GEMINI_MODEL	The code defaults to gemini-3.1-flash-lite. An example alternative is gemini-3.5-flash-lite. Use the model ID alone.
SYNC_SECONDS	Gmail polling interval. Defaults to 60 seconds and accepts 30–3,600.
BULK_DAILY	Bulk queue limit across mailboxes. Defaults to 400 messages in a rolling 24-hour window.
To try a different model without editing the file, stop the running development server and use the same PowerShell window for both commands.
$env:GEMINI_MODEL = "gemini-3.5-flash-lite"
npm run dev
The shell value overrides the file for that process. After stopping the server, run Remove-Item Env:GEMINI_MODEL -ErrorAction SilentlyContinue to clear the override. For a persistent change, set GEMINI_MODEL=gemini-3.5-flash-lite in backend/.env and restart. Mailora uses one configured model at a time.
Company knowledge
In Knowledge, enter the company name, services, opening hours, address, public contact details, website and business description. Choose Save company facts. Add a plain-text signature and use writing preferences for tone. Keep private notes, credentials and customer records out of these fields.
- Write one complete customer-facing fact per line. Keep each price with its currency, scope, conditions and exclusions. The description accepts up to 50,000 characters.
- Use Approved sources → Add for FAQs and policies. Each of the 60 available sources can hold up to 24,000 characters.
- To use website content, select Preview page, remove irrelevant or private text, then choose Approve & save. Repeat for each relevant page. Refresh fetches a new preview for approval.
- Saving a URL alone supplies the address. Mailora uses saved text for replies. It does not crawl the site during a conversation or run page JavaScript. Preview accepts public HTTPS pages on port 443 with up to 1.5 MB of HTML.
Example pricing policy
Use these fictional lines in a demo workspace only. Replace them with the company's approved terms before going live.
We design websites for small businesses, including bakeries and restaurants.
A five-page brochure website starts at LKR 45,000 and excludes hosting and domain registration.
Online store pricing depends on product count, payment integration and shipping requirements.
For an online store estimate, please share the approximate product count and preferred payment methods.
Try this demo message with the example facts.
I run a bakery and want to sell cakes online. How much would a website cost?

The reply should ask about product count and payment methods. The brochure site's starting price applies only to the brochure site.
Test and enable replies
1. Choose Demo email. Enter a fictional sender, subject and message, then select Add demo email → Generate Gemini draft. Check the wording and sources. Demo generation uses Gemini quota. Demo mail cannot be delivered.
2. Under Mailboxes, enable Use in automation for each intended inbox. Newly connected mailboxes start disabled.
3. Under Automation, start with AI drafts and select Apply mode. Both AI modes need a Gemini key and an enabled mailbox.
4. When ready, choose Auto reply, set the daily automatic send limit, select Apply mode and confirm. Live mode also requires at least one approved source or a saved description, service, opening time, address or public contact.
Mode	What happens to a new eligible inquiry
Manual	Mail syncs. The owner writes or generates each reply.
AI drafts	The worker prepares a draft. The owner approves and sends it.
Auto reply	The worker can send an answer, clarification or acknowledgement without a click.
For a live test, use two accounts you control. Send a new message from an address outside the connected mailboxes. Check Sent in Mailora and Gmail, then use Reply on the received message to test a follow-up. A live test sends real mail.
Reply rules
Only new Gmail messages less than 24 hours old and received after both activation and mailbox enablement qualify for automation. Changes to Knowledge, mode or mailbox state can invalidate queued work. Loading older mail or switching to Auto reply leaves existing drafts, reviews and failed messages for manual handling.

For automatic replies, the email must go directly to one connected mailbox with no CC or BCC. The sender and Reply-To must match, and Mailora must find a passing DMARC result in Gmail's headers. The worker checks that the incoming message is still the latest in the thread before sending.
Incoming message	Expected behavior in Auto reply
First inquiry with supported facts	Gemini writes a natural reply in the customer's language using the approved information.
First inquiry with missing details or a variable price	The reply can answer known parts and ask for what is missing. If the wording fails checks, Mailora can use a neutral clarification.
Booking, complaint or action request	A first reply can acknowledge the request. Mailora does not complete bookings, approve refunds or process payments.
Verified follow-up with a complete answer	Mailora can reply automatically in the same Gmail thread.
Follow-up needing an exception, decision or missing fact	Needs review. A suggested draft may be available.
Attachment, body over 12,000 characters, forwarded mail, changed Reply-To, multiple recipients, uncertain authentication or unclear quoted text	Held for review. Check the original in Gmail.
Detected security codes, automated notices, opt-outs, suspicious instructions or mail from connected accounts	Filtered. A simple follow-up such as “Thanks” can also be skipped.
A typical inquiry uses two Gemini requests, one to draft and one to check the answer. Large knowledge collections are processed in batches and can use additional calls. Local checks also compare numbers, currencies and links against cited facts. A failed API call can prevent any draft. AI and filters can make mistakes.

Follow-ups require a matching sender, mailbox, Gmail thread and reply to the latest verified automatic message. Gemini receives up to three recent verified exchanges. Manual interventions, repeated text or changed thread history can stop automation. English, Sinhala and Tamil have built-in greetings and closings.
Inbox and recovery
View or status	What to do
To reply	Find received Gmail messages, reviews, drafts, approved replies and failed jobs in one place.
Queued or Writing	Wait for the worker. Scheduled generation gets up to three attempts, with about one minute before the second and two minutes before the third.
Review or Failed	Read the reason. For a failed generation, resolve the error and select Generate Gemini draft. Restarting the server alone does not requeue a failed message.
Draft or Approved	Edit the text, select Save & approve, then Send approved reply. Generating or approving a draft alone does not send it.
Unconfirmed	Use Check Gmail Sent. If the exact Message-ID cannot be confirmed, inspect Gmail manually before any further action. Mailora does not automatically resend an uncertain submission.
Sent or AI replied	Open the conversation to see the saved reply. Gmail acceptance does not guarantee inbox placement.
The automatic reply limit defaults to 30 per UTC day across all mailboxes, configurable from 1 to 500. A failed send can consume a reserved slot. To reduce duplicates, the worker reserves the incoming Message-ID for a new inquiry or the previous reply ID for a follow-up. The earlier 15-minute sender cooldown has been removed.
Bulk send
Bulk send sends real mail independently of the reply mode. Use it only for recipients who agreed to receive the message.
1. Choose a connected sender. Paste addresses separated by commas or new lines.
2. Enter the subject and plain-text message. Check the sender and recipient count before confirming Send to all.
3. Monitor queued, sent and failed counts. Each recipient gets a separate email with a Reply STOP footer and a mailto unsubscribe header.
The interface submits batches of up to 1,000 addresses. The server validates addresses, removes duplicates within each batch and checks imported STOP requests when adding recipients. A later opt-out does not automatically remove already queued mail. Check the list again before resubmitting any batch.

Pause now affects automatic replies only. Stop and clear queue removes queued and failed bulk entries across all mailboxes. It cannot recall sent messages or cancel a send already in progress. Gmail HTTP 403 or 429 can pause bulk processing for an hour.
Troubleshooting
Symptom	Action
Login or origin error	Open the exact APP_ORIGIN. Keep the same host and port throughout login.
invalid_client or redirect_uri_mismatch	Check the Web client ID and secret as a pair. Copy the callback exactly from Mailboxes and restart after configuration changes.
Gemini HTTP 400 or 404	Verify the model ID, project access and support for structured JSON. Remove any endpoint suffix from the model ID.
Gemini HTTP 429	Check the correct project's rate limits. Keys in the same project share quota. Gemini requests and Mailora automatic sends have separate limits.
Gemini HTTP 503	The service may be temporarily unavailable. Retry later or test another available model. The generic key warning alone does not establish a bad key or exhausted quota. See Gemini API errors.
A basic prompt returns HTTP 200 but replies fail	Check the running model under Mailboxes, then generate a demo draft. A basic prompt only confirms that one request succeeded. Mailora also needs structured JSON and a verification response.
Inbox sync active but no reply	Check the message reason, last sync, mailbox switch, mode and daily limit. Test a fresh thread after applying settings.
Owner password lost	On the company host, run npm run reset-password -- --confirm. This invalidates sessions and pauses automatic replies. Change the temporary password in Settings immediately.
Deployment and handover
Keep one Node server and MongoDB running. The worker checks for work every five seconds when idle. The visible UI refreshes about every 12 seconds. You can close the browser. Stopping the backend stops sync and processing. Pending jobs can resume on restart.

The first sync imports up to 25 recent inbox messages. Load older imports earlier mail for manual use. A stale Gmail history cursor can trigger a scan of up to 1,000 recent messages. Local history can differ from Gmail after moves, deletions or replies made elsewhere.
- Local build — Run npm run build, set APP_ORIGIN=http://localhost:4000, register the matching callback and run npm start.
- Cloud — Follow the [deployment guide](docs/DEPLOYMENT.md). Use an HTTPS origin, one worker instance and a private database. The /api/health endpoint checks database connectivity.
- Privacy — Gemini receives customer text with common emails, long numbers and links masked, relevant conversation history, business facts and writing preferences. Masking is incomplete. Attachments are excluded. Review provider terms before processing customer mail.
- Storage — MongoDB retains readable messages, replies, bulk entries and company facts. Gmail refresh tokens are encrypted separately. Disconnecting keeps local history. Sessions last 12 hours. Activity displays the latest 40 events and audit records expire after 90 days.
- Client handover — Provide a clean copy with blank credential fields in backend/.env.example. Exclude backend/.env, databases, backups and logs. Protect the database backup and encryption key separately. Remove installer access after handover. Replace any credentials exposed in a shared archive.
Development and tests
React and Vite live in frontend/src/. Express, Gmail integration, Gemini, website previews and the worker live in backend/src/. Install dependencies from the root lockfile.

If the update's test file is present, start a local MongoDB server and run the following from the project root.
node tests/reply-flow.js
The suite uses a disposable local database with simulated Gmail and Gemini responses. It covers demo isolation, pricing, verified follow-ups, review decisions, duplicate protection, retries, daily limits and bulk processing. It sends no real mail.

See [testing and handover](docs/TESTING.md) and [MVP migration](docs/MIGRATION.md). Some original policy tests describe the earlier exact-text reply rules. Use the updated repl