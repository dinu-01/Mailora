# Import from the enhanced MVP

Run only on the original company's computer or server with permission. The script reads the earlier MongoDB database. It uses a separate collection prefix in the target database. Keep the original project and an independent backup. Never distribute the original .env, email database or a configured client's ZIP.

1. Stop the old app. Start the new installation, create its owner with the same email as the old company's creator and leave automation off. Do this before adding sources or connecting Gmail.
2. Check that the new MongoDB connection can also read the old database. The default source is ai-email-saas on the same MongoDB deployment. For a differently named source set MVP_DATABASE in backend/.env. If moving servers, perform this on a company-authorized host with the source restored to an isolated database first. Do not expose a MongoDB port to the internet.
3. Find the old company's 24-character ID at the end of the old /company/ID address. Replace the example text below with that ID. Run from the Mailora root.

```powershell
npm run import:mvp -- YOUR_24_CHARACTER_COMPANY_ID
```

The preview prints counts. If they are correct, the following command writes the import.

```powershell
npm run import:mvp -- YOUR_24_CHARACTER_COMPANY_ID --confirm
```

4. Refresh the new app and verify Knowledge, Inbox and Sent. Old imported messages are read-only. They cannot be auto-sent. If the previous project had several mailboxes, messages without an original mailbox ID are grouped under MVP history. A later Gmail sync can show a second, independently matched copy in that situation. The former app did not record a definitive source mailbox for every message.
5. Reconnect Gmail through the fixed callback. The new system uses separate sessions and new token encryption. Do not copy old login keys, passwords, OAuth tokens or the old callback. Review the imported text before allowing automatic replies.

Limits are 60 knowledge entries with 24,000 characters per entry. The script imports one company into an empty knowledge base and uses the same original owner email. It does not migrate any staff, billing, plaintext secrets or encrypted credentials. A repeated import skips existing message IDs and does not overwrite later knowledge edits. Back up the target before importing.
