# Studio 22

An invitation-only Android photo studio. Choose a scene in the globe, set the hour and add one or two original photos. A confirmed request sends the reference images followed by the actual scene to the OpenAI image edit API. Download the plain portrait or a decorative globe.

## The scene library

The library has 62 active scenes. Start Friends at the London wedding marked PICK ME!!!. Each successful portrait unlocks the next episode. Other shelves, searches, globe navigation and shuffle omit locked episodes. Each new episode shows a clue until the finished portrait reveals its caption. Replays stay available. The next-episode button opens photo selection or review. Only Generate photo can start a paid edit.

Progress is scoped to the guest or owner in the private gallery. The first unfinished entry in friendsScenes is the next one. Past successes count when the earlier episodes are finished. The database checks all prerequisites again at reservation time. Deleting a finished portrait retains credit. Failed, pending, uncertain and reviewed attempts cannot earn credit.

Search for Pearl Harbor to choose officer of the deck or anti-aircraft gunner. Both are fictional portraits. The Notebook places Kari on the dock as the recipient of Noah’s letters.

For 41 pop culture scenes, Poster typesets a local version of the portrait with the lines from lib/lines.ts. Clean gives the untouched AI result, Globe fits the caption inside the glass, and Original shows the source when available. The original Hawks treatment is unchanged. Saving or switching formats does not reserve a new edit.

Permanent scene IDs run from 0 through 69. Eight generic scenes are retired from selection. Old jobs retain their IDs, captions and access to saved results. To upgrade a deployment apply the jobs constraint, removed_success column and studio22 RPC from db/studio.sql before releasing the new client. Full photos and 320px previews for IDs 36–68 are sealed separately under plates with labels scene/ID and preview/ID. Scene 69 uses the same sealed assets in the private artwork store as s69 and t69. Apply db/launch.sql and provision the matching two sealed objects in the same transaction. Only authenticated requests can read those assets. The old preview table only covers IDs 0–35.

## Lower-memory phones

On phones reporting up to 4 GB of memory, Android phones without a memory estimate and Moto G Play devices, the editor uses a smaller globe preview and releases its drawing surfaces when covered. Returning users resume directly. Camera stills, AI requests, posters, globes and video exports retain their normal dimensions. The light Android test uses a simulated 4032 × 3024 camera image and throttled Chromium.

## Motion effects

On an eligible finished portrait, including previously saved results, choose **Make it move**. Scream is a still-only scene. Heist, Slot 22, Rip, Rain, Tape, Contact, Orbit, Marker, Nova and Kari cash use the 1024-square image on the device. Rip uses a two-color print until the user explicitly chooses to include an available original. Leaving Rip clears this choice. Drag the time control to download a full-resolution PNG of any moment, or make a seven-second silent video at 24 fps. Chrome uses WebCodecs and prefers H.264 MP4, with VP8 WebM as a fallback. A compatible native share sheet adds Share video. Keep the app visible while exporting.

The effects module loads on demand. Reduced motion starts on a still, and leaving the editor cancels work and releases its buffers. The animation, selected frame and video never replace the gallery record. Save files to keep them outside the editor. No new generation, upload, server job or allowance reservation is involved.

## Checks

Use Node 24. Run `npm ci`, `npm run check`, `npm test` and `npm run build`. The optional mobile browser suite requires Playwright and a local Chromium executable, configured with CHROMIUM_PATH. Tests use synthetic identities. They never place a paid request. The database regression script uses a new database inside a transaction and rolls back.

## Hosting and privacy

Vercel serves the Vite build and Node functions. Only the server reads OPENAI_API_KEY. Supabase holds the shared allowance and encrypted results. The project publishable identifier grants no table privileges. Private RPCs verify a separate high-entropy proof for each role. The encrypted template files and wrapped keys in this repository are useful only with a valid invitation. Plaintext originals remain on the phone unless explicitly submitted for editing.

The entrance accepts the privately distributed guest access code as well as existing invitations. Its encrypted alias preserves the guest account and gallery. It must not be replaced with a guessable PIN. The login page exchanges the invitation for a secure HttpOnly cookie. Treat the invitation as a password. Never store a real invitation, provider secret, original or decrypted plate in Git. Reissuing a role requires coordinating its new digest, key wrapper and database proof. Old invitations should be retained privately for recovery of older encrypted exports.

The studio allowance is shared and does not reset daily. The database atomically claims a UUID and reserves 40 cents before contacting the provider. New installations start at 200 cents. The owner can adjust the shared total up to 2,000 cents, including previous charges and holds. Reapplying db/studio.sql preserves the current setting. The studio enforces this allowance through reservations. Provider billing is separate. Actual usage can exceed a reservation. Unknown outcomes remain on hold. Resolve only after reviewing actual usage. Resolution keeps the charge. Removing a result erases its ciphertext and retains its charge and unique ID. Automatic retries only repeat delivery of a completed result to storage.

An online connection is required to open the studio or render a photo. The service worker retains only public icons, the manifest and the clock font. The browser shows reconnection guidance when offline.

## Before deployment

The production build compiles the Node handlers with NodeNext and runs the authentication, catalog, provider and database integration suites. The separate browser suite requires Playwright and Chromium. Run `npm run test:frontend` before releasing UI changes. This command fails if browser testing is unavailable, rather than counting a skipped test as success.

The inventory in qa/scene-inventory.json pins each reviewed title, image digest and action digest. On an intentional change, review the photo and final edit instructions together, then update only that entry. Add a new stable ID for a new concept. The inventory detects unreviewed changes to a file or prompt. It cannot judge the generated person's likeness.
