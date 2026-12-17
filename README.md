# The Village Crew

The Great Bhuvi Move of 2026 is a mobile-first way for friends to pitch in. Pick a mission, find a time, and take home a crew pass. Moving HQ gives Bhuvi one place to coordinate volunteers, site capacity and attendance.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the displayed localhost URL. With Supabase variables unset, development uses a local PostgreSQL database through PGlite. It runs the same migrations and starts with the 18–21 December 2026 campaign, three physical locations, and flexible remote support. The local Moving HQ is open for preview. Keep this preview on loopback and use test details. It stores data under `.village/`. The local schedule follows the machine clock. If the campaign dates have passed, open future operating hours in Moving HQ under Capacity or try the flexible remote mission.

Every location is open 24 hours a day from Friday 18 to Monday 21 December 2026, in 30-minute slots. Remote helpers can pick a slot or stay flexible. All hours are in IST. Migration `202612160012_new_dates.sql` sets these dates and removes the earlier 12–14 December slots. Bookings already made for the old dates are kept and are not moved.

Volunteers do not need accounts. Returning volunteers use the private link given after confirmation. Captain and administrator accounts are provisioned separately in production.

## Deployment

1. Create a private Supabase project. Link the Supabase CLI to it and run `supabase db push` from this directory. Review the seeded locations and times before exposing the app. The [Supabase Next.js guide](https://supabase.com/docs/guides/getting-started/quickstarts/nextjs) covers project configuration.
2. Disable public Auth sign-ups. Create staff accounts through **Authentication → Users**, copy their user UUIDs, and give each account only its intended role. Use separate accounts for different people and remove access when the move ends.

   ```sql
   insert into public.vh_admins (user_id) values ('ADMIN_AUTH_USER_UUID');
   insert into public.vh_location_captains (user_id, location_id)
   values ('CAPTAIN_AUTH_USER_UUID', 'a');
   insert into public.vh_aftermove_super_admins (user_id) values ('BHUVIS_AUTH_USER_UUID');
   ```

3. Deploy the app to an HTTPS Node.js host with Next.js App Router support. The production commands are `npm ci`, `npm run build`, and `npm start` on a Node server. Vercel can build the application using its Next.js preset. Set deployment secrets in the host's secret manager. Mount or provide the included `public/fonts` directory if packaging the Node application yourself.
4. Set the environment variables below. Generate distinct secrets with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`. Keep the management-token secret stable across deployments and separate between staging and production. Rotating it invalidates existing bearer links and printed QR codes.
5. Schedule an HTTPS request to `GET /api/jobs` with `Authorization: Bearer <CRON_SECRET>` every minute or at the shortest interval your host supports. Use your host scheduler or an authenticated external scheduler. This endpoint drains up to four jobs per request and applies the data retention policy, so schedule it even in manual WhatsApp mode. For Vercel-managed cron, use an interval your plan supports and follow its [cron configuration and authentication guidance](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs).
6. In **Moving HQ → Capacity**, configure physical location addresses, safe public locality, map links, arrival notes, captains, contact numbers, operating hours and capacities. Check staff assignments using separate logins. The exact address and arrival information appear only on confirmed private schedules and private Google Calendar entries.
7. Check the app on a phone via HTTPS and use test identities in staging before opening the invitation to the crew.

### Environment variables

[.env.example](.env.example) includes the full list. Only variables with `NEXT_PUBLIC_` are intended to be public. Keep all other values server-side.

| Area | Variables |
|---|---|
| Required application | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VILLAGE_TOKEN_SECRET`, `CRON_SECRET` |
| Google credentials | `GOOGLE_AUTH_MODE=adc` with service-account Application Default Credentials, or `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` |
| Google Sheets | `GOOGLE_SHEETS_SPREADSHEET_ID` |
| Google Calendar | `GOOGLE_CALENDAR_OLD_HOUSE_ID`, `GOOGLE_CALENDAR_STUDIO_ID`, `GOOGLE_CALENDAR_NEW_HOUSE_ID`, `GOOGLE_CALENDAR_REMOTE_ID` |
| WhatsApp manual | `WHATSAPP_DELIVERY_MODE=manual`, `OWNER_WHATSAPP_NUMBER` in E.164 |
| WhatsApp GREEN API | `WHATSAPP_DELIVERY_MODE=green`, `GREEN_API_URL`, `GREEN_API_INSTANCE_ID`, `GREEN_API_INSTANCE_TOKEN`, `NEXT_PUBLIC_APP_URL`, and optional `GREEN_API_MEDIA_URL` and `GREEN_API_WEBHOOK_TOKEN` |
| WhatsApp Cloud | `WHATSAPP_DELIVERY_MODE=cloud`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_GRAPH_API_VERSION`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_BOOKING_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` |
| Optional message templates | `WHATSAPP_REMINDER_TEMPLATE_NAME`, `WHATSAPP_INSTRUCTIONS_TEMPLATE_NAME`, `WHATSAPP_RESCHEDULED_TEMPLATE_NAME`, `WHATSAPP_CANCELLED_TEMPLATE_NAME`, `WHATSAPP_THANKS_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_MANAGE_BUTTON` |

For deployment, leave the local-preview flags unset. In a local production-build preview, `VILLAGE_DEMO=1` opts into the same test backend. `GOOGLE_DRIVE_FOLDER_ID` is listed for the alternate storage option in the brief. This implementation uses private Supabase Storage.

On a custom host, set `VILLAGE_CLIENT_IP_HEADER` only to an IP header overwritten by your trusted edge. Without a trusted header, requests share a rate-limit bucket. Vercel uses its forwarded address header.

### Google Sheets

1. Enable the Google Sheets API in a Google Cloud project and provision a dedicated service account.
2. Create a spreadsheet named **VILLAGE HQ — THE GREAT MOVE 2026** and keep general access restricted. Grant edit access to the service-account email and access only to the people who need the complete register.
3. Set `GOOGLE_SHEETS_SPREADSHEET_ID`. Choose the service-account authentication method below that your organization supports.
4. After a test booking, let the scheduler drain the outbox. The worker creates **Crew Members**, **Bookings**, **Locations**, **Attendance** and **Mission Tracker**. Keep these tabs dedicated to the mirror. The worker uses stable record IDs and atomically refreshes their managed cells, including removing rows for erasures. Use a separate tab for any manual analysis or reconciliation.
5. Use **Moving HQ → Integrations** to check credentials, see pending or failed work, and retry failures. The Sheets API writes explicitly typed cells, with formula-like strings escaped. [Google Sheets batch update guide](https://developers.google.com/workspace/sheets/api/guides/batchupdate)

After a successful registration, the app attempts Sheets sync in the background. The authenticated jobs schedule retries failures and catches later edits. **Moving HQ → Integrations → Sync Google Sheets now** can run a one-off sync of existing records.

#### Google authentication when key creation is disabled

Keep the organization policy in place. Set `GOOGLE_AUTH_MODE=adc` to use Application Default Credentials.

1. In the same Google Cloud project, also enable the **IAM Service Account Credentials API**.
2. On the service account, grant your Google login the **Service Account Token Creator** role. The service account still needs **Editor** access to the spreadsheet itself.
3. Install the Google Cloud CLI locally. In PowerShell, replace the example email with the service account address, then sign in as the Google login from step 2.

   ```powershell
   gcloud auth application-default login --impersonate-service-account="village-hq-sheets@YOUR_PROJECT.iam.gserviceaccount.com"
   ```

4. Restart the local app and use **Moving HQ → Integrations → Check connections**. For hosted sync, supply Application Default Credentials from a Google Cloud runtime identity or Workload Identity Federation with the appropriate service-account permissions. The local sign-in is for development. [Google’s service-account impersonation guide](https://docs.cloud.google.com/docs/authentication/use-service-account-impersonation)

#### Google Sheets on Vercel, without a key file

`adc` cannot work on Vercel, because the sign-in lives on your computer. Use Workload Identity Federation there. Run these once in PowerShell, signed in to `gcloud` as an owner of the project. Replace the first four values. `TEAM` is the name after `vercel.com/` in your project's address, and `VERCEL` is the project name.

```powershell
$TEAM="your-vercel-team"; $VERCEL="your-vercel-project"; $GCP="your-google-project-id"; $EMAIL="village-hq-sheets@your-google-project-id.iam.gserviceaccount.com"
$NUM=gcloud projects describe $GCP --format="value(projectNumber)"
gcloud services enable sts.googleapis.com iamcredentials.googleapis.com sheets.googleapis.com --project $GCP
gcloud iam workload-identity-pools create vercel --location=global --project $GCP
gcloud iam workload-identity-pools providers create-oidc vercel --location=global --project $GCP --workload-identity-pool=vercel --issuer-uri="https://oidc.vercel.com/$TEAM" --allowed-audiences="https://vercel.com/$TEAM" --attribute-mapping="google.subject=assertion.sub"
gcloud iam service-accounts add-iam-policy-binding $EMAIL --project $GCP --role=roles/iam.workloadIdentityUser --member="principal://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/vercel/subject/owner:${TEAM}:project:${VERCEL}:environment:production"
"projects/$NUM/locations/global/workloadIdentityPools/vercel/providers/vercel"
```

In Vercel, set `GOOGLE_AUTH_MODE=vercel`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` to the service account, and `GOOGLE_WORKLOAD_PROVIDER` to the last line printed. Check that the project's OIDC setting uses the **Team** issuer, then redeploy. The service account still needs **Editor** access to the spreadsheet. [Vercel's Google Cloud guide](https://vercel.com/docs/oidc/gcp)

If your organization already permits a dedicated service-account key, leave `GOOGLE_AUTH_MODE` blank and set `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`. The private key accepts real line breaks or literal escaped newlines.

### Google Calendar

Enable the Calendar API for the same service account. Create a private calendar for each location and grant the service-account email **Make changes to events**. Get each calendar's ID from its settings and populate the corresponding environment variable. Custom location IDs can use `GOOGLE_CALENDAR_<UPPERCASE_LOCATION_ID>_ID` with hyphens replaced by underscores. Scheduled bookings are mirrored as private events. A flexible remote booking has no event until it has a scheduled time. Rescheduling within a calendar updates the stored event. Reassignment to a different calendar moves the event, and cancellation removes it. Volunteers can use their ICS download without configuring Google. [Google Calendar event guide](https://developers.google.com/workspace/calendar/api/guides/create-events)

### WhatsApp through GREEN API

1. Create an instance and scan its QR code in WhatsApp under **Linked devices → Link a device**. Copy `apiUrl`, `idInstance` and `apiTokenInstance` from the instance page. [GREEN API setup](https://green-api.com/en/docs/before-start/)
2. Set `WHATSAPP_DELIVERY_MODE=green` in your host’s environment. Put the three instance values in `GREEN_API_URL`, `GREEN_API_INSTANCE_ID` and `GREEN_API_INSTANCE_TOKEN`. Set `GREEN_API_MEDIA_URL` to the console’s `mediaUrl` if provided. Set `NEXT_PUBLIC_APP_URL` to your deployed HTTPS site. Nothing is sent while it is blank, except on Vercel, where the production address is used instead. Keep the instance token in server-side environment variables.
3. For delivery receipts, generate a separate `GREEN_API_WEBHOOK_TOKEN`. Set the webhook URL in GREEN API to your HTTPS site followed by `/api/whatsapp/green/webhook`. Set the Webhook URL Token to `Bearer <your GREEN_API_WEBHOOK_TOKEN>`. Enable notifications for outgoing statuses and messages sent from the API and phone. [Webhook setup](https://green-api.com/en/docs/api/receiving/technology-webhook-endpoint/) · [Outgoing statuses](https://green-api.com/en/docs/api/receiving/notifications-format/outgoing-message/OutgoingMessageStatus/)
4. Redeploy. In **Moving HQ → Connections**, use **Check connections**. Everyone who joins is then sent their Crew ID card, their timings and their private Passport link, right after they register. If they add a portrait, the card waits up to 30 seconds for it. A portrait that arrives later sends the card once more, with the portrait on it. One message covers the whole sign-up, however many timings it has. This needs migrations `202612160013_send_id_card.sql` and `202612170014_photo_card.sql`. Reminders, changes and cards for later bookings go only to people who ticked the updates box. Keep the job runner active, since it retries anything the first attempt missed. If a card is refused, an admin can send it again from the booking’s details. The Developer plan is limited to three chats. [GREEN API plans](https://green-api.com/en/docs/about-tariffs/)

### WhatsApp Cloud API and template approval

1. Set up the business account and sender phone in Meta Business Manager. Use a server-side token with WhatsApp messaging access and with business template access for the optional health check. Set the sender phone-number ID and account ID, and choose a supported Graph API version from the Meta app.
2. In WhatsApp Manager submit a **Utility** template named `village_crew_booking_confirmation` for approval. Choose a language matching `WHATSAPP_TEMPLATE_LANGUAGE`, add an **image header** with a sample using fictitious information, and add six body parameters in this order.

   ```text
   Hey {{1}}!

   You’re officially part of The Village Crew.
   Crew ID: {{2}}
   Mission: {{3}}
   Location: {{4}}
   Date: {{5}}
   Time: {{6}}

   Thank you for making life a little lighter.
   Love, Bhuvi
   ```

3. If desired, add a dynamic **View my schedule** URL button as the first button. Its template URL is the production origin followed by `/manage/{{1}}`. Submit a fictitious sample suffix and set `WHATSAPP_TEMPLATE_MANAGE_BUTTON=1` only after approval. Keep the image header, six body parameters and button configuration consistent across the additional templates you enable.
4. Optional reminder, directions, reschedule, cancellation and thank-you templates use the same parameter order. Submit separate text for each purpose and configure its name. Administrators can queue an approved template from the booking detail. The ID card is sent automatically to everyone who joins. Later booking confirmations need consent. Additional messages are staff-triggered.
5. Configure the webhook callback as `https://<your-app>/api/whatsapp/webhook`, enter your chosen verify token, set your Meta app secret on the server, and subscribe the business account to the `messages` field. The webhook validates signatures and deduplicates status events. In HQ, provider acceptance, sent, delivered and read are distinct. For uncertain outcomes, compare with Meta before approving any resend.
6. Until the sender and its template are approved, set delivery mode to `manual`. The confirmation screen still offers the private PNG and management link. The optional **Message Bhuvi** button opens a prefilled text message, and volunteers or staff can attach the downloaded image in WhatsApp. [Meta template fundamentals](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview) · [Meta WhatsApp webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview)

### Storage, travel and retention

- The storage migration creates `village-private` with JPEG and PNG MIME types and a 5 MiB object limit. Keep it private and avoid adding broad client read policies. Uploaded photos are decoded, re-encoded as JPEG without EXIF, and capped at 1024 pixels. Cards render server-side from SVG paths using the bundled Shrikhand and Anek Latin fonts and the `public/linen.webp` paper texture. The card route authorizes crew-link and administrator access. It can also issue a 60-second signed download with `signed=1`. [Supabase bucket fundamentals](https://supabase.com/docs/guides/storage/buckets/fundamentals)
- By default, allow 45 minutes to travel between physical locations. Set `vh_application_settings.travel_default_minutes` or add per-direction overrides in `vh_travel_buffers(origin, destination, minutes)`. The date and duration builders use India Standard Time and 30-minute increments.
- `vh_application_settings.retention_days` defaults to 30. The worker erases eligible profiles once the last operating block is outside the retention window. A volunteer can remove their photo, revoke consent, or erase their details from the private schedule at any time. Erasure revokes their link, releases active capacity, queues private-object deletions, and removes the profile from provider mirrors. Anonymized booking counts and audit records remain.

Migration `202612160011_erase_crew.sql` adds two things:

- **Permanent delete.** In **Moving HQ → Crew directory** (or any booking's details), an admin can delete a crew member. This removes the profile, bookings, attendance, messages, stars, golden ticket, guestbook note and consents from the database, empties their photos and cards from storage, and queues the removal of their calendar events and spreadsheet rows. It can't be undone. One audit row stays, holding a random id and no personal details. If storage can't be reached, the files stay queued and the worker retries. Stars other people earned for a referral are kept.
- **Double entry check.** Signing up again with the same number and a matching name is stopped with a message, and the visitor can still confirm they are a different person. Moving HQ lists possible double entries side by side: same name and number, same number with different names, and same name with different numbers.

Run `supabase db push` before using either in production. Until then, deleting reports that nothing was deleted, and sign-ups work without the check.

The application tables use the lowercase `vh_` prefix. If the earlier migrations are already applied, run `supabase db push` before deploying the updated app. Migration `202612120007_prefix_tables.sql` renames the existing tables in place and updates their database functions.

Migration `202612120009_village_story.sql` adds the guestbook and public moving progress. Progress counts completed missions at active locations. In **Moving HQ → Capacity**, mark a mission completed to update the public count. A crew member can leave a private note or opt in to the public wall from their private pass. **Moving HQ → Guestbook** lets admins approve or hide opted-in notes. Editing a note sends it back for review, and erasing a crew profile removes its note.

Migration `202612120010_aftermove.sql` adds THE AFTERMOVE to every private Village Passport. The golden ticket starts at 15 verified stars. Apply the migration and designate Bhuvi’s existing Moving HQ account as an Aftermove super admin using the SQL in Deployment. In **Moving HQ → Aftermove**, Bhuvi can configure rewards and teaser drops, issue manual invitations, and publish the confirmed date and venue after all active moving missions are complete. HQ staff can verify remote or non-physical contributions and referrals. Missed days leave earned stars and best streaks intact.

Each participant has one permanent ticket. Keep `VILLAGE_TOKEN_SECRET` stable so printed admission QR codes remain valid. Participants can save their private golden ticket and share a keepsake. The Aftermove desk also includes guest capacity, budget, RSVP, one-time QR entry and WhatsApp invitations.
- Private links are bearer credentials. Exclude `/manage/*` paths and query strings for card/calendar routes from analytics and access-log exports. Keep downloaded passes and external spreadsheet exports private. Copies already downloaded or shared through WhatsApp stay with their recipients.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:browser
npm run build
```

The test runner uses PGlite by default and runs the same migrations against real PostgreSQL when `TEST_DATABASE_URL` points at a **new disposable database**. It creates the application schema and uses concurrent pool connections to test the final slot. Browser tests use an isolated local database with provider credentials removed. They cover the mobile and desktop booking flow, portrait skip, upload and removal, camera denial and simulated capture, card and upload failure, card image and QR decoding, the wrong attendance desk, ICS export and private schedule navigation. `tests/browser/options.spec.ts` presses every control on the invitation, booking form, passport and Moving HQ, including each way to delete someone. `tests/whatsapp-card.test.ts` runs the real sending code against a stand-in for Supabase and GREEN API, so no message leaves the machine.

Hosted Supabase Storage signing, physical iOS/Android cameras, WhatsApp in-app browsers, and live Google/Meta delivery require staging checks with the actual devices and configured accounts. The browser camera feed is simulated. Browser coverage includes Aftermove star credits, the unlock reveal, private ticket rendering and QR payload shape. Google and WhatsApp failure tests exercise the database delivery and retry logic without making external calls.

## Launch checklist

- [ ] Review the date range, physical locations, private addresses, mission caps and travel times.
- [ ] Apply migrations to staging and production separately.
- [ ] Create the admin and captain assignments and verify each staff role.
- [ ] Set the app URL, production secrets and the authenticated job schedule.
- [ ] Test an invitation, a booking, an ICS download and a QR scan over HTTPS.
- [ ] Verify an expired signed URL, a privacy deletion and the private spreadsheet access list.
- [ ] Set Bhuvi’s WhatsApp number, then choose manual delivery or verify the approved Cloud API template and webhook.
- [ ] Share the invitation once the campaign settings are confirmed.

## Created files

The starting workspace was empty. The implementation adds the following files.

| Area | Files |
|---|---|
| App | `app/layout.tsx`, `app/page.tsx`, `app/globals.css`, `app/icon.svg`, `app/not-found.tsx`, `app/manage/[token]/page.tsx`, `app/manage/[token]/book/page.tsx`, `app/hq/page.tsx` |
| Routes | `app/api/catalogue/route.ts`, `app/api/register/route.ts`, `app/api/manage/route.ts`, `app/api/card/route.ts`, `app/api/calendar/route.ts`, `app/api/hq/route.ts`, `app/api/hq/login/route.ts`, `app/api/hq/health/route.ts`, `app/api/jobs/route.ts`, `app/api/whatsapp/webhook/route.ts` |
| UI | `components/brand.tsx`, `components/home.tsx`, `components/registration.tsx`, `components/photo-booth.tsx`, `components/pass-panel.tsx`, `components/dashboard.tsx`, `components/scanner.tsx` |
| Libraries | `lib/domain.ts`, `lib/hq.ts`, `lib/db.ts`, `lib/security.ts`, `lib/crew.ts`, `lib/cards.ts`, `lib/providers.ts`, `lib/google-auth.ts` |
| PostgreSQL | `supabase/config.toml`, `202612120001_village.sql`, `202612120002_operations.sql`, `202612120003_campaign.sql`, `202612120004_storage.sql`, `202612120005_media.sql`, `202612120006_delivery.sql`, `202612120007_prefix_tables.sql`, `202612120008_weekend_hours.sql` |
| Artwork and font | `public/boxu-poster.webp`, `public/moving-day.webp`, `public/fonts/` |
| Verification | `tests/domain.test.ts`, `tests/database.test.ts`, `tests/browser/crew.spec.ts`, `playwright.config.ts` |
| Project setup | `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `.gitignore`, `.env.example`, `README.md` |
