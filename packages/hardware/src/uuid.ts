import type { Uuid } from "./types.js";

export function newUuid(): Uuid {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  throw new Error("crypto.randomUUID is not available in this environment");
}
