import { parseSchedule } from "./gtfs";
// Only a selected local file enters this isolated, short-lived parser.
self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    self.postMessage({ feed: parseSchedule(new Uint8Array(event.data)) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Invalid archive." });
  }
};
