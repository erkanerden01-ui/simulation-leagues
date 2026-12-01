# Simulation Leagues – iPhone Web Push

This is independent of the score editor. One subscriber (Mıgırdiç), private KV only; no subscription or secrets in GitHub. Do not overwrite the existing editor Worker.

## Cloudflare dashboard setup
1. Workers & Pages → Create → Worker named simulation-leagues-push. Deploy its default script.
2. Edit code: replace default code with push/worker.mjs and deploy.
3. Create a Workers KV namespace SL_PUSH_PRIVATE. Bind it to the new worker as PUSH_STORE.
4. Add a secret variable PUSH_KEY (a strong random password at least 16 characters). Share privately with recipient.
5. Add cron trigger */5 * * * * (every five minutes).
6. Open new worker HTTPS URL in Safari on iPhone 16.4+, Share → Add to Home Screen, open icon, enter setup code and enable notifications.
7. After device enrollment, change push/test-request.json id from none to a unique value via GitHub. Cron sends one test then records its ID. Do not store any personal or secret information in this file.

The worker polls data.json for confirmed videoPublication=published, skips all videos already published at first enrollment and sends each new video once (best-effort delivery). Notifications open the public YouTube match, not the private editor secret URL. Delays depend on the existing GitHub video sync, Cloudflare cron and iOS delivery. No real-device delivery verified until an iPhone subscribes. One device only; a new endpoint replaces the previous one. Do not reuse the setup secret as the match editor secret.
