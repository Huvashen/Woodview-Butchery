import {
  environment,
  formatCollection,
  ServiceDatabase,
  trackingLink,
  validSignature,
  WhatsAppClient,
} from "../_shared/whatsapp.ts";

interface Product {
  id: string;
  name: string;
  slug: string;
  unit: string;
  category: string;
  quantity_presets: number[];
  options: unknown[];
  available: boolean;
  active: boolean;
  price_cents: number;
}
interface Session {
  step?: "product" | "quantity" | "name" | "collection" | "confirm" | "done";
  productId?: string;
  quantity?: number;
  name?: string;
  collectionAt?: string | null;
  expectedTotal?: number;
  submissionId?: string;
  receipt?: { reference: string; tracking_token: string; status: string };
}
interface Message {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
  interactive?: { button_reply?: { id: string }; list_reply?: { id: string } };
}
interface Webhook {
  entry?: {
    changes?: {
      value?: { metadata?: { phone_number_id: string }; messages?: Message[] };
    }[];
  }[];
}
const money = (cents: number) =>
  new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(
    cents / 100,
  );

function website(): string {
  return environment("WOODVIEW_WEBSITE_URL").replace(/\/$/, "");
}

async function eligibleProducts(database: ServiceDatabase): Promise<Product[]> {
  const allowlist = (Deno.env.get("WHATSAPP_NATIVE_PRODUCT_SLUGS") ?? "").split(
    ",",
  ).map((value) => value.trim()).filter(Boolean);
  if (!allowlist.length) return [];
  const products = await database.request<Product[]>(
    "products?active=eq.true&available=eq.true&category=eq.cooked-meals&select=id,name,slug,unit,category,quantity_presets,options,available,active,price_cents",
  );
  return products.filter((product) =>
    allowlist.includes(product.slug) && product.unit === "item" &&
    product.options.length === 0
  ).slice(0, 8);
}

async function saveSession(
  database: ServiceDatabase,
  phone: string,
  state: Session,
): Promise<void> {
  await database.request("whatsapp_sessions?on_conflict=phone", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      phone,
      state,
      updated_at: new Date().toISOString(),
    }),
  });
}

async function handleMessage(
  database: ServiceDatabase,
  whatsapp: WhatsAppClient,
  message: Message,
): Promise<void> {
  const phone = message.from;
  if (!/^[1-9][0-9]{8,14}$/.test(phone)) return;
  const input = message.interactive?.button_reply?.id ??
    message.interactive?.list_reply?.id ?? message.text?.body?.trim() ?? "";
  const control = input.toLowerCase();
  const stored =
    (await database.request<{ state: Session; updated_at: string }[]>(
      `whatsapp_sessions?phone=eq.${
        encodeURIComponent(phone)
      }&select=state,updated_at`,
    ))[0];
  const state =
    stored && Date.now() - Date.parse(stored.updated_at) < 86_400_000
      ? stored.state
      : {};
  const products = await eligibleProducts(database);

  if (control === "stop") {
    await database.rpc("opt_out_whatsapp", { p_phone: phone });
    await saveSession(database, phone, {});
    await whatsapp.text(
      phone,
      "Your WhatsApp order updates have been stopped. You can still track an order using its private tracking link.",
    );
    return;
  }
  if (control === "website" || control === "help") {
    await whatsapp.text(
      phone,
      `Browse the full website or contact the store for assistance: ${website()}/contact`,
    );
    return;
  }
  if (
    !products.length || control === "menu" || control === "start" || !state.step
  ) {
    await whatsapp.text(
      phone,
      `Welcome to Woodview Butchery. Browse the menu and order for collection: ${website()}/. For store assistance, visit ${website()}/contact.`,
    );
    if (products.length) {
      await saveSession(database, phone, { step: "product" });
      await whatsapp.list(
        phone,
        "Choose an eligible cooked meal to order.",
        products.map((product) => ({
          id: `product:${product.id}`,
          title: product.name,
          description: money(product.price_cents),
        })),
      );
    }
    return;
  }
  if (state.step === "product" && input.startsWith("product:")) {
    const product = products.find((item) => item.id === input.slice(8));
    if (!product) {
      await whatsapp.text(
        phone,
        "That item is unavailable. Send MENU to start again.",
      );
      return;
    }
    await saveSession(database, phone, {
      step: "quantity",
      productId: product.id,
      submissionId: crypto.randomUUID(),
    });
    await whatsapp.list(
      phone,
      `Choose quantity for ${product.name}.`,
      product.quantity_presets.slice(0, 10).map((quantity) => ({
        id: `quantity:${quantity}`,
        title: `${quantity} item${quantity === 1 ? "" : "s"}`,
      })),
    );
    return;
  }
  if (state.step === "quantity" && input.startsWith("quantity:")) {
    const product = products.find((item) => item.id === state.productId);
    const quantity = Number(input.slice(9));
    if (!product || !product.quantity_presets.includes(quantity)) {
      await whatsapp.text(
        phone,
        "Choose an available quantity or send MENU to restart.",
      );
      return;
    }
    await saveSession(database, phone, { ...state, step: "name", quantity });
    await whatsapp.text(phone, "Please reply with your name for collection.");
    return;
  }
  const items = state.productId && state.quantity
    ? [{
      product_id: state.productId,
      quantity: state.quantity,
      preparation: "meal",
      options: [],
      instructions: "",
    }]
    : [];
  if (
    state.step === "name" && message.type === "text" && input.length > 0 &&
    input.length <= 120 && items.length
  ) {
    const slots = await database.rpc<string[]>("get_collection_times", {
      p_items: items,
    });
    if (!slots.length) {
      await whatsapp.text(
        phone,
        `No collection times are available. Please visit ${website()}/contact.`,
      );
      return;
    }
    await saveSession(database, phone, {
      ...state,
      step: "collection",
      name: input,
    });
    await whatsapp.list(phone, "Choose a collection time (South Africa).", [
      {
        id: "collection:asap",
        title: "ASAP",
        description: formatCollection(slots[0]),
      },
      ...slots.slice(0, 9).map((slot) => ({
        id: `collection:${slot}`,
        title: formatCollection(slot),
      })),
    ]);
    return;
  }
  if (
    state.step === "collection" && input.startsWith("collection:") &&
    items.length
  ) {
    const selected = input.slice(11);
    const slots = await database.rpc<string[]>("get_collection_times", {
      p_items: items,
    });
    if (!slots.length || (selected !== "asap" && !slots.includes(selected))) {
      await whatsapp.text(
        phone,
        "That slot is unavailable. Please send MENU to restart.",
      );
      return;
    }
    const quote = await database.rpc<{ estimated_total_cents: number }>(
      "quote_whatsapp_order",
      { p_items: items },
    );
    await saveSession(database, phone, {
      ...state,
      step: "confirm",
      collectionAt: selected === "asap" ? null : selected,
      expectedTotal: quote.estimated_total_cents,
    });
    const product = products.find((item) => item.id === state.productId);
    await whatsapp.buttons(
      phone,
      `${state.quantity} × ${product?.name ?? "Cooked meal"}. Estimate ${
        money(quote.estimated_total_cents)
      }. Pay at collection. Choose whether to receive WhatsApp updates.`,
      [{ id: "confirm:updates", title: "Confirm + updates" }, {
        id: "confirm:only",
        title: "Confirm only",
      }, { id: "menu", title: "Start again" }],
    );
    return;
  }
  if (
    state.step === "confirm" &&
    ["confirm:updates", "confirm:only"].includes(input) && items.length &&
    state.submissionId && state.expectedTotal !== undefined
  ) {
    if (!products.some((product) => product.id === state.productId)) {
      await whatsapp.text(
        phone,
        "That product is unavailable. Send MENU to restart.",
      );
      return;
    }
    try {
      const receipt = await database.rpc<NonNullable<Session["receipt"]>>(
        "place_order",
        {
          p_source: "whatsapp",
          p_request: {
            submission_id: state.submissionId,
            customer_name: state.name,
            cellphone: phone,
            collection_at: state.collectionAt ?? null,
            collection_asap: !state.collectionAt,
            items,
            expected_total_cents: state.expectedTotal,
            whatsapp_opt_in: input === "confirm:updates",
          },
        },
      );
      await saveSession(database, phone, { ...state, step: "done", receipt });
      await whatsapp.text(
        phone,
        `Order ${receipt.reference} ${
          receipt.status === "confirmed" ? "confirmed" : "received"
        }. Track your order: ${trackingLink(receipt.tracking_token)}`,
      );
    } catch (error: unknown) {
      await whatsapp.text(
        phone,
        `${
          error instanceof Error
            ? error.message
            : "Order could not be submitted."
        } Send MENU to review again.`,
      );
    }
    return;
  }
  if (state.step === "done" && state.receipt) {
    await whatsapp.text(
      phone,
      `Order ${state.receipt.reference}. Track your order: ${
        trackingLink(state.receipt.tracking_token)
      }. Send MENU to order again.`,
    );
    return;
  }
  await whatsapp.text(
    phone,
    `Please choose an option from the previous menu, send MENU to restart or visit ${website()}/.`,
  );
}

Deno.serve(async (request) => {
  const url = new URL(request.url);
  if (request.method === "GET") {
    if (
      url.searchParams.get("hub.mode") === "subscribe" &&
      url.searchParams.get("hub.verify_token") ===
        Deno.env.get("WHATSAPP_VERIFY_TOKEN") &&
      Deno.env.get("WHATSAPP_VERIFY_TOKEN")
    ) return new Response(url.searchParams.get("hub.challenge") ?? "");
    return new Response("Forbidden", { status: 403 });
  }
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  try {
    const raw = await request.arrayBuffer();
    if (
      !await validSignature(
        raw,
        request.headers.get("X-Hub-Signature-256"),
        environment("WHATSAPP_APP_SECRET"),
      )
    ) return new Response("Forbidden", { status: 403 });
    const payload = JSON.parse(new TextDecoder().decode(raw)) as Webhook;
    const database = new ServiceDatabase();
    const whatsapp = new WhatsAppClient();
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (
          change.value?.metadata?.phone_number_id !==
            environment("WHATSAPP_PHONE_NUMBER_ID")
        ) {
          continue;
        }
        for (const message of change.value.messages ?? []) {
          if (!message.id) continue;
          const claimed = await database.request<{ message_id: string }[]>(
            "whatsapp_inbound_events?on_conflict=message_id",
            {
              method: "POST",
              headers: {
                Prefer: "resolution=ignore-duplicates,return=representation",
              },
              body: JSON.stringify({ message_id: message.id }),
            },
          );
          if (!claimed?.length) continue;
          try {
            await handleMessage(database, whatsapp, message);
          } catch (error) {
            await database.request(
              `whatsapp_inbound_events?message_id=eq.${
                encodeURIComponent(message.id)
              }`,
              { method: "DELETE" },
            );
            throw error;
          }
        }
      }
    }
    return new Response("OK");
  } catch {
    return new Response("Webhook processing failed", { status: 500 });
  }
});
