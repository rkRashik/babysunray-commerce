import { apiGet, methodNotAllowed, parsePath } from "@/api/v1/http";
import { orderPath, toOrderDto } from "@/api/v1/order-schemas";
import { readOrder } from "@/modules/orders/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/v1/orders/{orderId}: the order with items, holds, history, requests, returns and quarantine; its money with finance:read.
export const GET = apiGet<{ orderId: string }>("orders:read", async ({ params, db, principal }) => {
  const { orderId } = parsePath(params, orderPath);
  return { data: toOrderDto(await readOrder(db, principal, orderId)) };
});

export const { POST, PUT, PATCH, DELETE, OPTIONS } = methodNotAllowed("GET");
