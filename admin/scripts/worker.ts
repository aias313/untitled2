/* Long-running scheduler for self-hosting: runs the same jobs as /api/cron every minute. */
import { runJobs } from "../src/lib/jobs";

async function tick() {
  try {
    const r = await runJobs();
    if (r.campaignsStarted || r.emailsSent || r.postsProcessed || r.errors.length) console.log(new Date().toISOString(), r);
  } catch (e) {
    console.error(e);
  }
}

tick();
setInterval(tick, 60_000);
