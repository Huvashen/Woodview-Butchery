export function environment(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment setting ${name}`);
  return value;
}

export class ServiceDatabase {
  private readonly url = environment("SUPABASE_URL");
  private readonly key = environment("SUPABASE_SERVICE_ROLE_KEY");

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("apikey", this.key);
    headers.set("Authorization", `Bearer ${this.key}`);
    headers.set("Content-Type", "application/json");
    const response = await fetch(`${this.url}/rest/v1/${path}`, {
      ...init,
      headers,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as {
        message?: string;
      };
      throw new Error(
        body.message ?? `Database request failed (${response.status})`,
      );
    }
    const body = await response.text();
    return (body ? JSON.parse(body) : null) as T;
  }

  rpc<T>(name: string, parameters: Record<string, unknown>): Promise<T> {
    return this.request<T>(`rpc/${name}`, {
      method: "POST",
      body: JSON.stringify(parameters),
    });
  }
}

export function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("0") ? `27${digits.slice(1)}` : digits;
}

export function formatCollection(value: string): string {
  return new Intl.DateTimeFormat("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Johannesburg",
  }).format(new Date(value));
}

export function trackingLink(token: string): string {
  return `${environment("WOODVIEW_WEBSITE_URL").replace(/\/$/, "")}/track/${
    encodeURIComponent(token)
  }`;
}

export async function validSignature(
  body: ArrayBuffer,
  signature: string | null,
  secret: string,
): Promise<boolean> {
  if (!signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const bytes = new Uint8Array(
    signature.slice(7).match(/.{2}/g)!.map((hex) => parseInt(hex, 16)),
  );
  return crypto.subtle.verify("HMAC", key, bytes, body);
}

export class WhatsAppClient {
  private readonly endpoint = `https://graph.facebook.com/${
    environment("WHATSAPP_GRAPH_VERSION")
  }/${environment("WHATSAPP_PHONE_NUMBER_ID")}/messages`;
  private readonly accessToken = environment("WHATSAPP_ACCESS_TOKEN");

  async send(to: string, payload: Record<string, unknown>): Promise<string> {
    const response = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        ...payload,
      }),
    });
    const data = await response.json() as {
      messages?: { id: string }[];
      error?: { code?: number };
    };
    if (!response.ok || !data.messages?.[0]?.id) {
      throw new Error(
        `WhatsApp API request failed (${response.status}, ${
          data.error?.code ?? "unknown"
        })`,
      );
    }
    return data.messages[0].id;
  }

  text(to: string, body: string): Promise<string> {
    return this.send(to, { type: "text", text: { body, preview_url: false } });
  }
  list(
    to: string,
    body: string,
    rows: { id: string; title: string; description?: string }[],
  ): Promise<string> {
    return this.send(to, {
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: body },
        action: {
          button: "Choose",
          sections: [{
            title: "Options",
            rows: rows.slice(0, 10).map((row) => ({
              ...row,
              title: row.title.slice(0, 24),
              description: row.description?.slice(0, 72),
            })),
          }],
        },
      },
    });
  }
  buttons(
    to: string,
    body: string,
    buttons: { id: string; title: string }[],
  ): Promise<string> {
    return this.send(to, {
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: body },
        action: {
          buttons: buttons.slice(0, 3).map((button) => ({
            type: "reply",
            reply: { id: button.id, title: button.title.slice(0, 20) },
          })),
        },
      },
    });
  }
}
