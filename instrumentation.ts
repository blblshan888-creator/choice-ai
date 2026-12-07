export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.APP_ENV === "pilot") {
    const { assertPilotConfiguration } = await import("@/src/server/runtime-config");
    assertPilotConfiguration();
  }
}
