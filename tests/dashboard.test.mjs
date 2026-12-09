import test from "node:test";
import assert from "node:assert/strict";
import { dashboardStats, dashboardMarkup } from "../public/admin-dashboard.mjs";
test("Dashboard separa recebimentos de valor reservado e respeita datas de São Paulo", () => {
  const data = {
    bookings: [
      {
        state: "confirmed",
        createdAt: "2026-12-09T04:00:00Z",
        arrival: "2026-12-10",
        departure: "2026-12-12",
        totalCents: 500000,
        source: "Direto",
      },
      {
        state: "payment_pending",
        createdAt: "2026-12-08T12:00:00Z",
        arrival: "2026-12-11",
      },
    ],
    payments: [
      { state: "paid", createdAt: "2026-12-09T02:00:00Z", amountCents: 12000 },
      {
        state: "pending",
        createdAt: "2026-12-09T04:00:00Z",
        amountCents: 500000,
      },
      { state: "paid", createdAt: "2026-12-09T05:00:00Z", amountCents: 24000 },
    ],
    categories: 6,
    photos: 184,
    videos: 6,
    storage: { ready: false },
    activity: [],
  };
  const stats = dashboardStats(data, 7, "2026-12-09");
  assert.equal(stats.revenue, 36000);
  assert.equal(stats.average, 18000);
  assert.equal(stats.series.at(-2).value, 12000);
  assert.equal(stats.series.at(-1).value, 24000);
  assert.equal(stats.groups[1].count, 1);
  assert.equal(stats.upcoming.length, 1);
  const markup = dashboardMarkup(
    data,
    ["overview", "content", "gallery", "audit"],
    7,
  );
  assert.ok(!markup.includes('data-tab="payments"'));
  assert.ok(!markup.includes("data-record="));
  assert.ok(markup.includes("O cuidado começa"));
});
