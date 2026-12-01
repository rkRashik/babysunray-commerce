import { apiPost, methodNotAllowed, parsePath } from "@/api/v1/http";
import { inspectionRequest, quarantinePath, toOrderDto } from "@/api/v1/order-schemas";
import { assertPermission } from "@/modules/auth/principal";
import { orderView } from "@/modules/orders/access";
import { inspectQuarantineOnce } from "@/modules/orders/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/v1/orders/{orderId}/inspections/{quarantineItemId}: pass (restocked once) or fail (stays out of stock).
export const POST = apiPost<{ orderId: string; quarantineItemId: string }, typeof inspectionRequest>(
  "stock:receive",
  { body: inspectionRequest, status: 200 },
  async ({ params, body, idempotencyKey, db, principal }) => {
    // The answer is the order, customer included: not for a role that only handles stock.
    assertPermission(principal, "orders:read");
    const { orderId, quarantineItemId } = parsePath(params, quarantinePath);
    const { value, replayed } = await inspectQuarantineOnce(db, principal, idempotencyKey, {
      orderId,
      quarantineItemId,
      expectedVersion: body.version,
      outcome: body.outcome,
      note: body.note ?? null,
    });
    return { value: toOrderDto(orderView(principal, value)), replayed };
  },
);

export const { GET, PUT, PATCH, DELETE, OPTIONS } = methodNotAllowed("POST");
