# Company-owned deployment

## Prepare the host

Use a separate VM or isolated cloud project for each client. Have the company own the domain, DNS, administrator account, Docker volumes, backups, Google project and billing account. Do not place customer data, secrets or a running database in the ZIP. Give the company a fresh copy for each install.

Use a Linux host with persistent encrypted storage, Docker Engine with Compose v2, a compatible CPU for MongoDB 8, sufficient memory and Node.js 22.14+ for the setup script. A supported Node 24 container can run the script instead. Point a dedicated domain such as mail.example.com to the host. Allow ports 80 and 443 to Caddy. Restrict SSH to trusted operators. Do not expose the database or app ports. Use outbound network controls to prevent the application from reaching internal or cloud metadata services. Permit Google API access and the public company pages approved for import.

## Start the supplied stack

From the extracted Mailora directory, run the following on the host.

```sh
umask 077
node scripts/setup.js
chmod 600 backend/.env
```

Without Node on the host, run the setup script as the current Linux user in a temporary container instead.

```sh
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:24-bookworm-slim node scripts/setup.js
```

The company owner fills in backend/.env privately. Set APP_ORIGIN to the production HTTPS origin, for example https://mail.example.com with no trailing slash. Use fresh GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GEMINI_API_KEY values for this company. Keep the generated SETUP_TOKEN, ENCRYPTION_KEY, DB_ADMIN_PASSWORD and DB_PASSWORD safe. Leave database passwords as random hex. Compose supplies production mode, database host, fixed internal port and proxy trust. The local MONGODB_URI is ignored by Compose.

```sh
docker compose --env-file backend/.env config --quiet
docker compose --env-file backend/.env up -d --build
docker compose --env-file backend/.env ps
```

The deployment uses Caddy for HTTPS, a private MongoDB network and a database-specific app user. MongoDB creates the users only when its data volume is empty. Changing password values in backend/.env alone will not rotate existing database credentials. Keep the app at one replica. Check HTTPS and /api/health through the public domain. The health endpoint checks the database. It cannot verify Gmail or Gemini.

On first launch, the customer visits the HTTPS domain, creates the owner account and configures company facts. Add the exact callback shown by Mailboxes to the customer's OAuth Web client, for example https://mail.example.com/api/gmail/callback. This installation has no shared SaaS callback. Keep the testing and production Google projects separate where appropriate.

## Permissions, privacy and release

- The company signs in to its own Gmail. Never ask for mailbox passwords or OAuth tokens. Disconnect any test mailboxes before production. Use test data until company authorization and review are complete.
- An external Google OAuth app in Testing requesting Gmail scopes can lose refresh access after seven days. Do not assume an indefinite 24/7 connection in Testing. Choose the proper Google audience and complete applicable verification and restricted-scope security assessment before selling or running this for real mail. Self-hosting alone does not grant Google approval.
- Gemini receives selected content for drafting and classification. Review data terms, project billing, provider access policies and applicable Workspace API data-use requirements. Use a company-approved configuration for private data. Do not put personal, sensitive or confidential information into unpaid Gemini services. Keep test messages synthetic. OpenAI or the software developer receives no in-app telemetry from this package.
- Cloud operators and anyone with shell, storage, database or secrets access could read company data. The deployment owner should generate final keys, remove installer access and rotate credentials seen during setup. Enable disk encryption, off-host encrypted backups and restricted infrastructure access. Keep ENCRYPTION_KEY recoverable with a separate secure backup. If compromised, pause, disconnect and revoke the affected accounts, rotate and reconnect under a new key. Never circulate raw logs, email screenshots or secret values.
- Agree a retention policy for each company. Disconnect is not deletion. To erase an installation, first stop automation, revoke OAuth grants and remove local data plus backups according to the company's approved policy. Do not remove a database volume as a troubleshooting measure.
- Keep the service online for automation. Monitor last sync, queue growth, Needs review, quota and unconfirmed replies. Confirm system time against a reliable clock. Pausing cannot recall already submitted messages.

## Operations

Backup the company database and server configuration before every update. Test restore on a separate network-isolated instance with no outbound Gmail access. With the service running, an operator can create a private database archive.

```sh
umask 077
docker compose --env-file backend/.env exec -T mongo sh -c 'mongodump -u mailora -p "$DB_PASSWORD" --authenticationDatabase mailora --db mailora --archive --gzip' > mailora-backup.archive.gz
```

Move that archive to encrypted backup storage outside the project. Keep all backup files out of Git and deployment packages. For maintenance, pause automation, stop the app service, take a consistent backup, replace the source while preserving backend/.env and the same Compose volumes, then repeat the build command. Verify health, data and Gmail connections before enabling replies again. Never use down -v for an update.

Owner recovery on Compose uses a private shell on the company host.

```sh
docker compose --env-file backend/.env exec app node scripts/reset.js --confirm
```

Use the temporary password once and change it in Settings. This resets login sessions and pauses automation. For normal credential changes, update backend/.env privately and run the Compose up command again. If the Google client changes, reconnect mailboxes.

## Official references

- [OAuth for Web applications](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)
- [Gmail scopes and verification](https://developers.google.com/workspace/gmail/api/auth/scopes)
- [Google Workspace API user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)
- [Gmail history and resynchronization](https://developers.google.com/workspace/gmail/api/guides/sync)
- [Gemini API terms](https://ai.google.dev/gemini-api/terms)
