// Counts how often the tools are used so the admin dashboard can show it. Fire and forget.
import { pb } from "../lib/pb.js";

export function track(type) {
  pb.send("/api/haul/track", { method: "POST", body: { type }, requestKey: null }).catch(() => {});
}
