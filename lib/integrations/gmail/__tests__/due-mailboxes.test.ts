import { test } from "node:test";
import assert from "node:assert/strict";
import { syncDueMailboxes } from "@/lib/integrations/gmail/sync";

test("with Gmail switched off, the cron touches no mailbox at all", async () => {
  const saved = process.env.GMAIL_INTEGRATION_ENABLED;
  delete process.env.GMAIL_INTEGRATION_ENABLED;
  try {
    assert.deepEqual(await syncDueMailboxes(), []);
  } finally {
    if (saved !== undefined) process.env.GMAIL_INTEGRATION_ENABLED = saved;
  }
});
