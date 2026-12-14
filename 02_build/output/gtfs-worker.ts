import { parseSchedule } from "./gtfs";
// Only a selected local file enters this isolated, short-lived parser.
self.onmessage = (event: MessageEvent<unknown>) => {
  try {
    if (!(event.data instanceof ArrayBuffer)) {
      self.postMessage({ error: "Invalid archive payload." });
      return;
    }
    self.postMessage({ feed: parseSchedule(new Uint8Array(event.data)) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Invalid archive." });
  }
};
