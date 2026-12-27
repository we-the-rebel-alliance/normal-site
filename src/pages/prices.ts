import { escapeHtml, renderPage, type SiteConfig } from "../layout.ts";

interface PlanRow {
  readonly name: string;
  readonly price: string;
  readonly priceNote?: string;
  readonly allowance: string;
  readonly allowanceNote?: string;
  readonly computer: string;
  readonly voice: string;
  readonly topups: string;
}

const PLANS: readonly PlanRow[] = [
  {
    name: "Free",
    price: "$0 / mo",
    allowance: "$0.50 / mo",
    computer: "Bring your own Computer",
    voice: "Not included",
    topups: "Off",
  },
  {
    name: "Norm",
    price: "$20 / mo",
    allowance: "$6 / mo",
    computer: "2 vCPU, 8 GiB, 20 GB disk, 100 h / mo awake",
    voice: "Counts against allowance",
    topups: "On",
  },
  {
    name: "Enorm",
    price: "$60 / mo",
    allowance: "$20 / mo",
    computer: "4 vCPU, 16 GiB, 50 GB disk, 160 h / mo awake",
    voice: "Counts against allowance",
    topups: "On",
  },
  {
    name: "Ultranorm",
    price: "$200 / mo",
    allowance: "$75 / mo",
    computer: "8 vCPU, 32 GiB, 100 GB disk, 250 h / mo awake",
    voice: "Counts against allowance",
    topups: "On",
  },
  {
    name: "Team",
    price: "$25 / seat / mo",
    priceNote: "min 3 seats",
    allowance: "$8 / seat / mo",
    allowanceNote: "pooled",
    computer: "2 vCPU, 8 GiB, 20 GB disk, 120 h / seat / mo awake",
    voice: "Counts against allowance",
    topups: "On",
  },
];

export function buildPricesPage(config: SiteConfig = {}): string {
  const rows = PLANS.map((plan) => {
    const pNote = plan.priceNote ? `<span class="cell-note">${escapeHtml(plan.priceNote)}</span>` : "";
    const aNote = plan.allowanceNote ? `<span class="cell-note">${escapeHtml(plan.allowanceNote)}</span>` : "";
    return `      <tr>
        <td class="nowrap"><strong>${escapeHtml(plan.name)}</strong></td>
        <td class="nowrap">${escapeHtml(plan.price)}${pNote}</td>
        <td class="nowrap">${escapeHtml(plan.allowance)}${aNote}</td>
        <td>${escapeHtml(plan.computer)}</td>
        <td>${escapeHtml(plan.voice)}</td>
        <td class="nowrap">${escapeHtml(plan.topups)}</td>
      </tr>`;
  }).join("\n");

  const signInButton = config.appUrl
    ? `\n    <a class="btn" href="${escapeHtml(config.appUrl)}" rel="noopener">Sign in</a>`
    : "";

  return renderPage({
    path: "prices/index.html",
    navKey: "prices",
    title: "Prices | Normal",
    description:
      "Decided subscription prices, monthly model allowances, Computer limits, and extra usage credit rules for Normal. Paid checkout is not open yet.",
    canonicalPath: "/prices",
    config,
    bodyHtml: `
<section aria-label="Prices">
  <div class="eyebrow">
    <span class="tag">Prices</span>
    <span>Checkout is not open yet</span>
  </div>
  <h1>Plans and prices</h1>
  <p class="lead">
    These are the decided prices and monthly allowances for Normal. Paid checkout is not open yet. Today, Normal is open by invitation only.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="/join">I have an invitation</a>${signInButton}
  </div>
</section>

<div class="callout">
  <strong>Prices exclude VAT.</strong> VAT is added at checkout where applicable. Cloud Computers sleep automatically when idle.
</div>

<section class="sec" aria-label="Plan comparison">
  <div class="sec-kicker">Monthly plans</div>
  <h2>What each plan includes</h2>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th scope="col">Plan</th>
          <th scope="col">Price (excl. VAT)</th>
          <th scope="col">Included allowance</th>
          <th scope="col">Computer</th>
          <th scope="col">Voice</th>
          <th scope="col">Top-ups</th>
        </tr>
      </thead>
      <tbody>
${rows}
      </tbody>
    </table>
  </div>
  <p class="note-muted">
    Every plan includes Norm (DeepSeek V4.1 Flash). Team plans require a minimum of 3 seats and pool the monthly allowance across the team.
  </p>
</section>

<section class="sec" aria-label="Extra usage and credit">
  <div class="sec-kicker">Extra usage</div>
  <h2>Top-ups and credit rules</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">No checkout fee</span>
      <span class="spec-val">On paid plans, $20 paid gives $20 of credit. There is no checkout fee on top.</span>
    </li>
    <li>
      <span class="spec-key">Usage rate</span>
      <span class="spec-val">Use beyond your monthly allowance is billed at 1.25&times; model list price.</span>
    </li>
    <li>
      <span class="spec-key">First 7 days</span>
      <span class="spec-val">New paid accounts may top up at most $25 during the first 7 days.</span>
    </li>
    <li>
      <span class="spec-key">Refund window</span>
      <span class="spec-val">Unused credit can be refunded within 14 days.</span>
    </li>
    <li>
      <span class="spec-key">Free plan</span>
      <span class="spec-val">Free accounts cannot buy credit and do not include voice or a cloud Computer.</span>
    </li>
    <li>
      <span class="spec-key">Your own providers</span>
      <span class="spec-val">You may connect your own model provider or subscription with no markup from Normal.</span>
    </li>
  </ul>
</section>
`,
  });
}
