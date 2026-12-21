import { normalizePhone, validSignature } from "./whatsapp.ts";

Deno.test("normalizes South African local and international numbers", () => {
  if (normalizePhone("082 123 4567") !== "27821234567") {
    throw new Error("Local conversion failed");
  }
  if (normalizePhone("+27 82 123 4567") !== "27821234567") {
    throw new Error("International conversion failed");
  }
});

Deno.test("accepts genuine signatures and rejects modified payloads", async () => {
  const payload = new TextEncoder().encode('{"entry":[]}');
  const secret = "test-secret";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = "sha256=" +
    Array.from(
      new Uint8Array(await crypto.subtle.sign("HMAC", key, payload)),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
  if (!await validSignature(payload.buffer, signature, secret)) {
    throw new Error("Valid signature rejected");
  }
  if (
    await validSignature(
      new TextEncoder().encode("modified").buffer,
      signature,
      secret,
    )
  ) throw new Error("Modified payload accepted");
  if (await validSignature(payload.buffer, null, secret)) {
    throw new Error("Missing signature accepted");
  }
});
