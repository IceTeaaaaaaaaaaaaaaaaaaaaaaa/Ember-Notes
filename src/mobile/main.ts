// Android entry: Node globals first, then the vault bridge, then the normal Ember UI.
import "./globals";

async function boot() {
  const { installBridge } = await import("./bridge");
  try {
    await installBridge();
  } catch (e) {
    document.getElementById("boot")!.textContent = `Ember couldn't open its notes: ${e instanceof Error ? e.message : e}`;
    throw e;
  }
  document.documentElement.classList.add("mobile");
  await import("../renderer/src/main");
  document.getElementById("boot")?.remove();
}
void boot();
