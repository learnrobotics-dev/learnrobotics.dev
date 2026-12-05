// Consistent shared version identifiers for shared dependencies across local
// testing and browser env

export const TEAVM_PIN = "2026-11-16";

export const JDK_VERSION = "25.0.5.1.2";
// -min1 = jlink'd runtime image with only java.base + jdk.zipfs. Bump the
// suffix when the module set or jlink flags change — consumers re-download.
export const JDK_PIN = `corretto-${JDK_VERSION}-min1`;
