// Token launch radar model.
//
// The board ranks protocols that record no token in the sealed snapshot by an
// implied launch value derived only from the snapshot's own figures:
//
//   implied = TVL x category ratio x growth adjustment x age adjustment
//
// The category ratio is measured, not assumed: for every protocol whose token
// already trades (a market cap is recorded), the snapshot gives mcap / TVL.
// The median of those ratios inside the protocol's category is the yardstick
// for a pre-token protocol in the same category, shrunk toward the global
// median in proportion to how few trading samples the category has, so a
// category measured from one or two tokens cannot set an extreme ratio on
// its own. The growth adjustment follows the recorded seven-day TVL change
// through a saturating curve, and the age adjustment rewards a protocol that
// has run longer with no token recorded, with diminishing returns. Wrapped,
// staked and bridged products of tokens that already trade are left off the
// board, the same separation the watchlist rule makes, and each row names
// the already-trading peers its ratio was measured from.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface TradingPeer {
  name: string;
  mcap: number;
  ratio: number;
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  cat: string;
  chains: string[];
  tvl: number;
  ch7: number | null;
  ageYears: number | null;
  ratio: number;
  ratioCat: number | null;
  ratioN: number;
  ratioGlobal: boolean;
  gAdj: number;
  aAdj: number;
  val: number;
  watch: boolean;
  peers: TradingPeer[];
  steps: string[];
}

export interface Yardstick {
  cat: string;
  ratio: number;
  n: number;
}

export interface Radar {
  asOf: string;
  floorUsd: number;
  scanned: number;
  noToken: number;
  trading: number;
  globalRatio: number;
  yardstick: Yardstick[];
  rows: RadarRow[];
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const protocols = (raw.protocols as Record<string, unknown>[]).map((p) => ({
    slug: String(p.slug),
    name: String(p.name),
    category: p.category === null || p.category === undefined ? null : String(p.category),
    chains: Array.isArray(p.chains) ? p.chains.map(String) : [],
    tvl_usd: Number(p.tvl_usd),
    change_7d: p.change_7d === null || p.change_7d === undefined ? null : Number(p.change_7d),
    mcap_usd: p.mcap_usd === null || p.mcap_usd === undefined ? null : Number(p.mcap_usd),
    listed_at: p.listed_at === null || p.listed_at === undefined ? null : String(p.listed_at),
    gecko_id: p.gecko_id === null || p.gecko_id === undefined ? null : String(p.gecko_id),
    symbol: p.symbol === null || p.symbol === undefined ? null : String(p.symbol),
  }));
  return {
    as_of: String(raw.as_of),
    floor_usd: Number(raw.floor_usd),
    protocols,
    watchlist: Array.isArray(raw.watchlist) ? raw.watchlist.map(String) : [],
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

/** A protocol records no token when neither identifier is present. */
export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Wrapped, staked or bridged products of a token that already trades. */
export function isProductOfTradingToken(p: Protocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  const name = p.name;
  if (/\s(?:v2|v3|2\.0|3\.0)$/i.test(name)) return true;
  if (/\b(?:wrapped|staked|staking)\b/i.test(name)) return true;
  const first = name.split(/\s+/)[0] ?? '';
  if (EXCHANGE_PREFIXES.some((e) => e.toLowerCase() === first.toLowerCase())) return true;
  return false;
}

interface RatioTable {
  global: number;
  byCategory: Map<string, { ratio: number; n: number }>;
  yardstick: Yardstick[];
  tradingCount: number;
}

/** Measure mcap / TVL from the protocols whose token already trades. */
export function measureRatios(protocols: Protocol[]): RatioTable {
  const all: number[] = [];
  const grouped = new Map<string, number[]>();
  for (const p of protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    all.push(ratio);
    const cat = p.category ?? 'Uncategorised';
    const list = grouped.get(cat) ?? [];
    list.push(ratio);
    grouped.set(cat, list);
  }
  const global = clamp(median(all), 0.02, 3);
  const byCategory = new Map<string, { ratio: number; n: number }>();
  const yardstick: Yardstick[] = [];
  for (const [cat, list] of grouped) {
    const ratio = clamp(median(list), 0.02, 3);
    byCategory.set(cat, { ratio, n: list.length });
    yardstick.push({ cat, ratio: round4(ratio), n: list.length });
  }
  yardstick.sort((a, b) => b.n - a.n || a.cat.localeCompare(b.cat));
  return { global: round4(global), byCategory, yardstick, tradingCount: all.length };
}

/**
 * The ratio applied to a pre-token protocol: its category's median mcap/TVL
 * shrunk toward the global median in log space with weight n/(n+8), where n
 * is the category's trading-sample count. Log space keeps one extreme
 * sample (a category measured from a single token trading at 3x TVL) from
 * dragging the applied ratio far from the global figure, while a category
 * with many samples keeps close to its own median.
 */
function ratioFor(
  p: Protocol,
  table: RatioTable,
): { ratio: number; catRatio: number | null; n: number; global: boolean } {
  const cat = p.category ?? 'Uncategorised';
  const hit = table.byCategory.get(cat);
  if (hit === undefined) return { ratio: table.global, catRatio: null, n: 0, global: true };
  const shrunk = Math.exp((hit.n * Math.log(hit.ratio) + 8 * Math.log(table.global)) / (hit.n + 8));
  return { ratio: round4(clamp(shrunk, 0.02, 3)), catRatio: hit.ratio, n: hit.n, global: false };
}

/**
 * Seven-day TVL growth through a saturating curve: +18% earns about x1.19,
 * -14% costs about x0.85, and no single week moves the value by more than
 * x1.35 or below x0.65, so momentum separates neighbours without letting
 * one hot week outrank a protocol ten times its size.
 */
export function growthAdjustment(change7d: number | null): number {
  if (change7d === null || !Number.isFinite(change7d)) return 1;
  return round4(1 + 0.35 * Math.tanh(change7d / 30));
}

/**
 * Years tracked with no token recorded, saturating toward x1.30: the first
 * year of survival counts most, and a six-year protocol earns only a little
 * more than a three-year one.
 */
export function ageAdjustment(listedAt: string | null, asOf: string): { adj: number; years: number | null } {
  if (listedAt === null) return { adj: 1, years: null };
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return { adj: 1, years: null };
  const years = (end - start) / (365.25 * 24 * 3600 * 1000);
  return { adj: round4(1 + 0.3 * (1 - Math.exp(-years / 2.5))), years: round4(years) };
}

function money(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function capitalFor(tvl: number): number {
  if (tvl >= 1_000_000_000) return 2500;
  if (tvl >= 200_000_000) return 1000;
  if (tvl >= 50_000_000) return 500;
  return 250;
}

function gasFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $6-20 in gas per transaction';
  if (chain === 'Bitcoin') return 'about $2-8 in network fees per transaction';
  return 'under $1 in gas per transaction';
}

interface FarmContext {
  name: string;
  chain: string;
  chains: string;
  chainCount: number;
  amt: string;
  half: string;
  gas: string;
  weeks: number;
  tvlNow: string;
  exitTvl: string;
  budget: string;
  attention: string;
}

function farmContext(p: Protocol): FarmContext {
  const amt = capitalFor(p.tvl_usd);
  const weeks = p.tvl_usd >= 200_000_000 ? 8 : 6;
  const chain = p.chains[0] ?? '';
  // Fees over the whole plan: a handful of deposits, top-ups and claims at
  // the chain's typical cost, plus the capital itself and its one top-up.
  const fees = chain === 'Ethereum' ? 120 : chain === 'Bitcoin' ? 40 : 15;
  const budget = amt + amt / 2 + fees;
  const attentionMinutes = 30 + weeks * 5 + 20;
  return {
    name: p.name,
    chain: chain || 'its main chain',
    chains: p.chains.slice(0, 3).join(', ') || 'its main chain',
    chainCount: p.chains.length,
    amt: money(amt),
    half: money(amt / 2),
    gas: gasFor(chain),
    weeks,
    tvlNow: money(p.tvl_usd),
    exitTvl: money((p.tvl_usd * 2) / 3),
    budget: money(budget),
    attention: `about ${Math.round(attentionMinutes / 15) / 4} hours`,
  };
}

const FARM_FAMILIES: { match: string[]; steps: (c: FarmContext) => string[] }[] = [
  {
    match: ['Dexs'],
    steps: (c) => [
      `Open ${c.name} on ${c.chain} and add about ${c.amt} of liquidity to one of its busiest pools, split evenly between the two sides; budget ${c.gas} and roughly 20 minutes for the deposit.`,
      `Keep the position in place for at least ${c.weeks} weeks and top it up by ${c.half} once if the pool still ranks among the protocol's deepest, since sustained liquidity is what a points or fee-share programme can measure.`,
      `Swap a small amount through the pool twice a week (about $50 a trade) so the wallet shows regular use, not a single deposit; each swap costs ${c.gas}.`,
      `Check the protocol's rewards or points page every Sunday and screenshot the balance; five minutes a week keeps a record if a snapshot is ever disputed.`,
      `Exit only if the pool's TVL falls by more than a third from the level in this snapshot, or after a token launches and any claim window has passed.`,
    ],
  },
  {
    match: ['Lending'],
    steps: (c) => [
      `Supply about ${c.amt} of a stablecoin or ETH to ${c.name} on ${c.chain}; the deposit takes about 15 minutes and costs ${c.gas}.`,
      `Borrow a small amount against the deposit (around 20% of its value) and repay it within a week, so the wallet registers as both a lender and a borrower rather than a passive depositor.`,
      `Hold the supply position for ${c.weeks} weeks or longer and add ${c.half} midway if rates stay competitive; time in the market is the input most lending points systems reward.`,
      `Review the position every Sunday for rate changes and liquidation risk; five minutes a week is enough at a 20% borrow ratio.`,
      `Withdraw if utilisation stays above 95% for a week or the protocol's TVL drops by more than a third from this snapshot's level.`,
    ],
  },
  {
    match: ['Yield', 'Yield Aggregator', 'Leveraged Farming', 'Liquidity Manager'],
    steps: (c) => [
      `Deposit about ${c.amt} into ${c.name}'s largest vault on ${c.chain}; expect roughly 15 minutes and ${c.gas} for the approval and deposit.`,
      `Leave the deposit compounding for at least ${c.weeks} weeks, and add ${c.half} once if the vault's TVL is still growing; vault tenure is the metric a future distribution can read.`,
      `Open a second, smaller position (about ${c.half}) in a different vault or on another of its chains (${c.chains}) so the wallet is not tied to a single strategy.`,
      `Check the vault's APY and TVL every Sunday and note both; a five-minute weekly check catches a strategy that has stopped earning.`,
      `Withdraw if the vault's TVL halves from this snapshot's level or the strategy's yield stays under 2% for three straight weeks.`,
    ],
  },
  {
    match: ['Derivatives', 'Options', 'Basis Trading', 'Prediction Market'],
    steps: (c) => [
      `Fund a trading account on ${c.name} (${c.chain}) with about ${c.amt} of margin; the deposit takes about 15 minutes and costs ${c.gas}.`,
      `Place small trades two or three times a week for ${c.weeks} weeks, keeping each position under 10% of the account, so the wallet builds a genuine volume history at controlled risk.`,
      `Keep cumulative fees in view: budget roughly $30-80 over the ${c.weeks} weeks for trading fees, and stop adding volume if fees pass 3% of the account.`,
      `Record volume, fees and PnL every Sunday in a simple log; five minutes a week makes any future points claim easy to evidence.`,
      `Close all positions if the protocol's open interest or TVL falls by more than a third from this snapshot, or if spreads widen beyond 0.5% on its main market.`,
    ],
  },
  {
    match: ['CDP', 'Dual-Token Stablecoin'],
    steps: (c) => [
      `Mint about ${c.half} of ${c.name}'s stablecoin against roughly ${c.amt} of collateral on ${c.chain}, keeping the collateral ratio above 200%; the mint takes about 20 minutes and costs ${c.gas}.`,
      `Put the minted stablecoin to work in the protocol's own savings or pool for at least ${c.weeks} weeks, so the wallet shows both minting and holding activity.`,
      `Repay a quarter of the debt once midway and re-mint it a week later; the extra round trip costs ${c.gas} and shows the position is actively managed.`,
      `Check the collateral ratio every Sunday and top up collateral if it drifts under 180%; five minutes a week keeps liquidation risk remote.`,
      `Close the position if the stablecoin trades more than 2% from its peg for three days, or if protocol TVL falls by more than a third from this snapshot.`,
    ],
  },
  {
    match: ['RWA'],
    steps: (c) => [
      `Complete any identity check ${c.name} requires (about 20 minutes, no fee) and buy about ${c.amt} of its tokenised asset on ${c.chain}; budget ${c.gas} for settlement.`,
      `Hold the position for at least ${c.weeks} weeks and reinvest any yield it pays back into the same asset, so the wallet shows a compounding holder rather than a one-off buyer.`,
      `Add ${c.half} once if the asset's TVL is still rising, keeping the total under 5% of a portfolio; real-world-asset programmes tend to reward size held over time.`,
      `Review statements and yield payments monthly, about 10 minutes, and keep the records; regulated products sometimes ask holders to evidence holding periods.`,
      `Sell if the underlying asset's reporting lapses for a quarter, or if the protocol's TVL falls by more than a third from this snapshot's level.`,
    ],
  },
  {
    match: ['Risk Curators', 'Onchain Capital Allocator'],
    steps: (c) => [
      `Allocate about ${c.amt} to a ${c.name} curated vault on ${c.chain}, choosing the vault with the longest track record; the deposit takes about 15 minutes and costs ${c.gas}.`,
      `Stay allocated for at least ${c.weeks} weeks and add ${c.half} once if the curator's allocations keep performing; curators can only reward capital that stayed through a full cycle.`,
      `Spread a second allocation of about ${c.half} to another of its vaults or chains (${c.chains}) so one strategy's drawdown cannot dominate the result.`,
      `Read the curator's allocation updates every Sunday, about five minutes, and note any strategy change that affects the vault.`,
      `Withdraw if the vault posts two consecutive losing weeks beyond 5%, or if the protocol's TVL falls by more than a third from this snapshot.`,
    ],
  },
  {
    match: ['Restaking', 'Staking Pool', 'Liquid Restaking'],
    steps: (c) => [
      `Stake about ${c.amt} of ETH or its liquid equivalent through ${c.name} on ${c.chain}; the stake takes about 15 minutes and costs ${c.gas}.`,
      `Keep the stake in place for at least ${c.weeks} weeks without unstaking, and add ${c.half} once if rewards accrue as expected; uninterrupted stake duration is what restaking points measure.`,
      `Delegate to an operator with a clean slashing record and check the delegation weekly, about five minutes, so the stake is not silently idle.`,
      `Claim or restake any rewards monthly rather than weekly to keep transaction costs near ${c.gas} per claim.`,
      `Begin unstaking if the operator is slashed, rewards stop for two weeks, or protocol TVL falls by more than a third from this snapshot.`,
    ],
  },
  {
    match: ['Privacy'],
    steps: (c) => [
      `Use ${c.name} on ${c.chain} for a genuine private transfer of about ${c.half}; the first use takes about 20 minutes including setup and costs ${c.gas}.`,
      `Repeat a private transaction once a week for ${c.weeks} weeks with varying amounts between $50 and ${c.half}, so the wallet shows sustained, ordinary use.`,
      `Keep total exposure modest, around ${c.amt} across the ${c.weeks} weeks, since privacy tools carry regulatory uncertainty that argues for small, deliberate positions.`,
      `Keep a private log of dates and amounts, five minutes a week, stored offline; it evidences use without publishing it.`,
      `Stop if the protocol's TVL falls by more than a third from this snapshot or its contracts are paused for more than a week.`,
    ],
  },
  {
    match: ['Launchpad', 'NFT Marketplace', 'Indexes', 'AI Agents', 'Decentralized AI'],
    steps: (c) => [
      `Create an account or wallet profile on ${c.name} (${c.chain}) and complete its basic verification; allow about 20 minutes and ${c.gas}.`,
      `Take part in its core activity with about ${c.amt} spread over ${c.weeks} weeks — small, regular participation rather than one large action — so the wallet builds a believable activity history.`,
      `Join one of its community channels and complete any official quests or check-ins weekly; ten minutes a week keeps the account visibly active.`,
      `Log each action with its date and cost every Sunday, five minutes, so any future eligibility snapshot can be matched against the record.`,
      `Wind down if activity on the platform falls by more than a third from this snapshot's TVL trend, or if no new programme appears within two months.`,
    ],
  },
];

function genericSteps(c: FarmContext): string[] {
  return [
    `Start using ${c.name} on ${c.chain} with about ${c.amt} committed to its core product; the first deposit or trade takes about 20 minutes and costs ${c.gas}.`,
    `Keep that position or activity going for at least ${c.weeks} weeks, adding ${c.half} once if the protocol's TVL is still growing, since sustained use is what a future distribution can measure.`,
    `Use the product in a second way as well — a different feature or another of its chains (${c.chains}) — with about ${c.half}, so the wallet is not a single-transaction account.`,
    `Check the protocol's dashboard and announcements every Sunday, about five minutes, and keep a dated log of balances and actions.`,
    `Exit if the protocol's TVL falls by more than a third from this snapshot's level, or once a token has launched and any claim window has closed.`,
  ];
}

export function farmSteps(p: Protocol): string[] {
  const ctx = farmContext(p);
  const cat = p.category ?? '';
  const family = FARM_FAMILIES.find((f) => f.match.includes(cat));
  const steps = family === undefined ? genericSteps(ctx) : family.steps(ctx);
  // Two closing steps written from this protocol's own snapshot figures, so
  // every plan carries its concrete exit line and its full cost in money
  // and time, not only the category's generic shape.
  steps.push(
    `Watch the exit line: ${ctx.name} holds ${ctx.tvlNow} of TVL across ${ctx.chainCount} chain${ctx.chainCount === 1 ? '' : 's'} in this snapshot, so treat a fall below ${ctx.exitTvl} (two thirds of that level) as the signal to unwind within a week.`,
  );
  steps.push(
    `Budget the whole plan at about ${ctx.budget} over ${ctx.weeks} weeks — the ${ctx.amt} starting position, one ${ctx.half} top-up, and fees running at ${ctx.gas} — plus ${ctx.attention} of attention in total.`,
  );
  return steps;
}

const BOARD_SIZE = 200;

/**
 * The already-trading protocols in each category whose mcap/TVL sits closest
 * to the category median, as yardstick evidence: the peers a reader sees are
 * the ones the median actually represents, not the category's outliers.
 */
function tradingPeers(protocols: Protocol[]): Map<string, TradingPeer[]> {
  const grouped = new Map<string, { name: string; mcap: number; ratio: number; tvl: number }[]>();
  for (const p of protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const cat = p.category ?? 'Uncategorised';
    const list = grouped.get(cat) ?? [];
    list.push({ name: p.name, mcap: p.mcap_usd, ratio: round4(p.mcap_usd / p.tvl_usd), tvl: p.tvl_usd });
    grouped.set(cat, list);
  }
  const peers = new Map<string, TradingPeer[]>();
  for (const [cat, list] of grouped) {
    const med = median(list.map((x) => x.ratio));
    const representative = [...list]
      .sort((a, b) => Math.abs(Math.log(a.ratio / med)) - Math.abs(Math.log(b.ratio / med)) || b.tvl - a.tvl)
      .slice(0, 3)
      .sort((a, b) => b.tvl - a.tvl || a.name.localeCompare(b.name));
    peers.set(
      cat,
      representative.map(({ name, mcap, ratio }) => ({ name, mcap, ratio })),
    );
  }
  return peers;
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: Radar } {
  const table = measureRatios(snapshot.protocols);
  const peersByCategory = tradingPeers(snapshot.protocols);
  const watchlist = new Set(snapshot.watchlist);
  const candidates = snapshot.protocols.filter(
    (p) => recordsNoToken(p) && !isProductOfTradingToken(p) && p.tvl_usd > 0,
  );
  const scored = candidates.map((p) => {
    const { ratio, catRatio, n, global } = ratioFor(p, table);
    const gAdj = growthAdjustment(p.change_7d);
    const { adj: aAdj, years } = ageAdjustment(p.listed_at, snapshot.as_of);
    const raw = p.tvl_usd * ratio * gAdj * aAdj;
    return { p, ratio, catRatio, ratioN: n, ratioGlobal: global, gAdj, aAdj, years, raw };
  });
  scored.sort((a, b) => b.raw - a.raw || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));
  const chosen = new Map<string, (typeof scored)[number]>();
  for (const s of scored) if (watchlist.has(s.p.slug)) chosen.set(s.p.slug, s);
  for (const s of scored) {
    if (chosen.size >= BOARD_SIZE) break;
    chosen.set(s.p.slug, s);
  }
  const final = [...chosen.values()].sort(
    (a, b) => b.raw - a.raw || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug),
  );
  const rows: RadarRow[] = [];
  let previous = Number.POSITIVE_INFINITY;
  final.forEach((s, i) => {
    const val = Math.max(1, Math.min(Math.round(s.raw), previous));
    previous = val;
    rows.push({
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      cat: s.p.category ?? 'Uncategorised',
      chains: s.p.chains,
      tvl: s.p.tvl_usd,
      ch7: s.p.change_7d,
      ageYears: s.years,
      ratio: s.ratio,
      ratioCat: s.catRatio,
      ratioN: s.ratioN,
      ratioGlobal: s.ratioGlobal,
      gAdj: s.gAdj,
      aAdj: s.aAdj,
      val,
      watch: watchlist.has(s.p.slug),
      peers: peersByCategory.get(s.p.category ?? 'Uncategorised') ?? [],
      steps: farmSteps(s.p),
    });
  });
  const board: BoardRow[] = rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.val,
    farm_steps: r.steps,
  }));
  const radar: Radar = {
    asOf: snapshot.as_of,
    floorUsd: snapshot.floor_usd,
    scanned: snapshot.protocols.length,
    noToken: snapshot.protocols.filter(recordsNoToken).length,
    trading: table.tradingCount,
    globalRatio: table.global,
    yardstick: table.yardstick,
    rows,
  };
  return { board, radar };
}

/** The gate's board rules, checked before anything is written. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  const ranks = new Set<number>();
  let previous = Number.POSITIVE_INFINITY;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (const row of byRank) {
    if (!slugs.has(row.slug)) return `slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (ranks.has(row.rank)) return `rank ${row.rank} appears twice`;
    ranks.add(row.rank);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `bad value at rank ${row.rank}`;
    if (row.implied_value_usd > previous) return `value rises at rank ${row.rank}`;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `farm steps count at rank ${row.rank}`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `farm step of ${len} chars at rank ${row.rank}`;
    }
  }
  for (let r = 1; r <= board.length; r++) if (!ranks.has(r)) return `rank ${r} is missing`;
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `watchlist slug ${slug} is missing`;
  if (new Set(board.map((r) => r.implied_value_usd)).size === 1) return 'every value is the same';
  return null;
}

export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
