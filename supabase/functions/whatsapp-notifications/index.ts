import {
  environment,
  formatCollection,
  normalizePhone,
  ServiceDatabase,
  trackingLink,
  WhatsAppClient,
} from "../_shared/whatsapp.ts";

interface Job {
  id: string;
  order_id: string;
  audience: "customer" | "staff";
  event_key: string;
}
interface Order {
  reference: string;
  cellphone: string;
  collection_at: string;
  tracking_token: string;
  whatsapp_opt_in: boolean;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (
    request.headers.get("Authorization") !==
      `Bearer ${Deno.env.get("WHATSAPP_WORKER_SECRET") ?? ""}` ||
    !Deno.env.get("WHATSAPP_WORKER_SECRET")
  ) return new Response("Unauthorized", { status: 401 });
  try {
    const database = new ServiceDatabase();
    const whatsapp = new WhatsAppClient();
    const jobs = await database.rpc<Job[]>("claim_order_notifications", {
      p_limit: 10,
    });
    for (const job of jobs) {
      let status = "sent";
      let externalId: string | null = null;
      let lastError: string | null = null;
      try {
        const orders = await database.request<Order[]>(
          `orders?id=eq.${job.order_id}&select=reference,cellphone,collection_at,tracking_token,whatsapp_opt_in`,
        );
        const order = orders[0];
        if (!order || (job.audience === "customer" && !order.whatsapp_opt_in)) {
          status = "skipped";
        } else {
          const recipient = normalizePhone(
            job.audience === "staff"
              ? environment("WHATSAPP_STAFF_PHONE")
              : order.cellphone,
          );
          if (!/^[1-9][0-9]{8,14}$/.test(recipient)) {
            throw new Error("Recipient number is invalid.");
          }
          const template = environment(
            job.audience === "staff"
              ? "WHATSAPP_STAFF_TEMPLATE"
              : "WHATSAPP_CUSTOMER_TEMPLATE",
          );
          const values = [
            order.reference,
            job.event_key.replaceAll("_", " "),
            formatCollection(order.collection_at),
            trackingLink(order.tracking_token),
          ];
          externalId = await whatsapp.send(recipient, {
            type: "template",
            template: {
              name: template,
              language: {
                code: Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") ?? "en",
              },
              components: [{
                type: "body",
                parameters: values.map((text) => ({ type: "text", text })),
              }],
            },
          });
        }
      } catch (error: unknown) {
        status = "failed";
        lastError = error instanceof Error
          ? error.message
          : "Notification failed";
      }
      await database.request(`notification_outbox?id=eq.${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          external_id: externalId,
          last_error: lastError,
          updated_at: new Date().toISOString(),
        }),
      });
    }
    return Response.json({ processed: jobs.length });
  } catch {
    return new Response("Notification worker unavailable", { status: 500 });
  }
});
