# Banking

Banking is a simulation package. Installed, every agent has a bank account, debit and credit cards become items an
agent may start with, every counter sells by card, cash machines and payroll become place bundles, and every phone
banks. Removed, none of it runs; the cards agents hold stay valid items that nothing offers any more.

Known practice: a *double-entry ledger* in miniature (every move has a source and a destination), and the add-on
shape of `weather-addon.md` decisions 3, 5 and 6: an installed package adds one section to an entity's page, only
while installed (*entity component system*, *progressive disclosure*).

## Decisions

1. **Install state.** `liveSession.banking` holds the package's defaults (`balance`, `creditLimit`); its presence
   means installed (`bundles/banking.ts`). Installed and removed from the Simulation panel and the Add palette, like
   personal transport.
2. **Items by package.** Base items (`itemPresets`) are always offered. A package lists its own item presets in
   `packageContents` (`bundles/package-items.ts`); `offeredItemPresets(project)` returns base plus installed, and
   the item picker reads only that. `installedPackages(project)` tells the run and the bundle picker what is in. Other
   packages (Clothing) add one entry to `packageContents`.
3. **Accounts.** Each agent's account opens with its own Bank section values (`person.bank`), else the package's
   defaults. An account holds a balance and, for the credit card, a debt and a limit. A place has a till
   (`tillOf(id)`, `place:<id>`), the owner's account: a place with payroll opens it with its own sum, one paid only by
   card opens it at 0 on the first sale. Rules (`bundles/bank.ts`): no overdraft (a till included), a credit card never
   goes past its limit, paying off never goes past the debt, sums are whole and above 0.
4. **Actions are data.** The bundle format gained, per action: `shows` (items shown, not used up: "debit card"),
   `moves` (money from `cash`, `account`, `debit` or `credit` to `cash`, `account`, `credit`, `person` or `place`, a
   `sum` and an optional `max`) and `tells: balance`. An action name may hold `{amount}` and `{person}`, which the
   agent fills in ("withdraw 20", "transfer 15 to @max"). An action that `moves` and `gives` hands the item over in the
   same action, once the money has moved. A bundle may name the `package` that provides it; it is offered and run only
   while that package is installed. So may a single action: a base bundle carries a package's actions, and a thing whose
   every action is left out is not there. No place has code of its own.
5. **Cards at counters.** `byCard(name, sum, gives)` (`bundles/banking-bundles.ts`) is the package's share of a
   counter: a debit and a credit action into the till, scoped to Banking. The `machine` bundle sells each menu row
   for cash as before, and by card ("buy ticket by debit card": the price moves, the ticket comes). `counter-service`
   gains a card reader at the counter ("pay for flat white by credit card", the menu price); staff still make the item.
   Its staff read "Ana Lima paid 4 by card" in their next wake. The old `card-payments` bundle (a free sum at a
   reader) is retired: every counter takes cards, and loading a project drops it (`bundle-migration.ts`).
6. **Bundles.** `cash-machine` (withdraw, deposit, check balance, with a debit card shown; a cap per withdrawal),
   `payroll` (decision 7) and `phone-banking`, which the package adds to every phone (`packageItemBundles`): check
   balance, transfer to a person, pay off the card.
7. **Wages.** A place with the `payroll` bundle pays every staff member a wage once a day at its payday hour, from its
   till. Staff are the counter's picked staff, else the people who work at the place (`placeMembers`), as everywhere
   else. The package's defaults are the bundle's (till 500, wage 60 a day, payday 18); each place sets its own in the
   bundle's form. The world clock pays (`builder/scripts/society-wages.ts`), never a body, so fixed, seeded and model
   runs are paid alike, whether the staff member came in that day or not; staff not in the run are skipped. A till
   short of a wage pays that person nothing: the record gets an `unpaid` entry and the person reads "Bakery could not
   pay your wage of 60: its till is short" in their next wake. A paid wage reads "Bakery paid your wage of 60".
   Each wage, paid or not, is also a Feed line naming the staff member, the place and what the till holds after it.
8. **Every body, one path.** The `use` verb (LLM bodies) and the mechanical errands go through `useThing`
   (`builder/scripts/society-use.ts`). A mechanical body standing where a machine pays out cash, holding under 10,
   takes cash out: fixed rules take 20, seeded rules draw the sum from the run's seed. Otherwise, standing where a
   counter sells by card, it buys an item it does not hold yet with a card it holds, once a visit and never where it
   works: fixed rules take the menu's first (debit before credit), seeded rules draw one from the run's seed. At a
   `counter-service` reader it steps up to the counter to pay; when no model body among the staff is there to make the
   order, the counter serves it at once (a `served` entry), so a café of bodies on rules still sells its coffee.
   While Banking is installed the run takes every agent the world moves money for, on its default rules too: one with
   a card or its own bank values, and the staff a place with payroll pays (`runsInWorld`). Without Banking only
   agents whose mind is set in the Mind tab run.
9. **Truth vs observation.** The wake never shows a balance; an agent learns it by checking (machine or phone). Money
   news (a wage, a transfer in, a card sale for staff) shows in the wake's New line once, then clears.
10. **Replay.** Every move is a `bank` entry in the world record (agent, from, to, sum, party); a wage's agent is the
   till. The opening accounts include each payroll till.
   `replayAccounts(opening, record)` rebuilds every account from the record alone with the same `accountChange`,
   and refuses a record that breaks the rules. Replay starts after the record's `opening` entry when it has one
   (`afterOpening`), for every caller, so moves already in the opening's balances are never counted twice.
   A sale into a place's till is also a payment (`noopolis.payment.v1`, `bundles/payments.ts`): its `bank` entry carries
   a `payment` id (`pay-<n>`, the run's n-th payment, stable under replay), the `place`, the `item` and both sides after
   it (`sellerBalance`, `buyerBalance`, `buyerOwed` on credit). `paymentsOf` reads only those entries, never presence or
   needs, and numbers each payment's `session` from the record's explicit `session` entries (the world writes one
   each time its clock goes back, silent rewinds included). The record starts with an `opening` entry: the accounts
   the run began with (`source` `design`, or `legacy` for a save made before openings were recorded). A legacy opening
   says what that save held: `prior: "holdings"` (balances only, no receipt made up for them) or `prior: "receipts"`
   (its `bank` entries, kept verbatim before the opening, with the sessions that format implied marked `inferred`; the
   older field stays on disk as saved). `openingOf` reads it and `runProblems` replays from it (receipts before it count
   only for unique ids), so replay holds after the design's balances are edited. Ordinary reload and a cancelled reset
   keep the run and its logical id (saved with the holdings, written on the first open of a save that had none, even
   while paused): a saved run restores its opening, sessions and `bank` entries with its tills and holdings
   (`society-wallets.ts`), so the receipts always explain the balances. It also restores each agent's ongoing visit
   (`visits`: the place, where it stood and its `arrive` entry, put back among the money entries where it happened),
   so someone who paid and stayed inside has still paid this visit, and only leaving and coming back starts a new one.
   A save from before visits were kept restores none. A confirmed reset discards the run's money
   and saved holdings and starts a fresh run of the same design: no receipts carry over and payroll pays no wage for
   the clock going back, and the run gets a new id. The page reads payments with `readPayments` (worker op `payments`,
   paged by a count of payments, restarting when the run id changes); each page names the session the run is in now,
   also after a rewind with no sale yet, and its `banking` flag tells a run without Banking from one with no sale.
11. **Editor.** Cards show in the inventory with their own icons (`card`, `credit`). The agent's Tools tab shows a Bank
   section only while Banking is installed: opening balance, debit and credit card switches (which add and remove the
   card items) and the credit limit. Every place but a home shows a Money section in its own Tools tab
   (`place-money.ts`): Takes cards (adds or removes its counter), Pays wages (adds or removes Payroll) with the till,
   wage a day and payday hour, who is paid and, while a run plays, what the till holds now. Without Banking it offers
   to install it in one click.

## Live edits and loadouts

- **Live edits:** while a run plays, the agent's Live tab shows its cash, bank balance and card debt first, then its
  cards and items.
  An operator may give or take an item, change a count, or switch a card on or off; the balance is read-only. Every
  edit reaches the running world at once, for fixed, seeded and model bodies alike, and is an `edit` entry in the
  world record (by `operator`, the change and the holding it leaves). Changes the run makes by itself (use, hand,
  take, a bank move, a wage) are `holding` entries, so a timeline replay reads the holding of its moment from the record
  (`holdingAt`), read-only. Starting values in the Tools tab stay as they are.
- **Loadouts:** saving an agent keeps its items and `person.bank`; adding it to a city brings them along. Without
  Banking the city neither shows nor runs its cards or account (`supportedItems`); they stay on the agent and come
  back once the package is installed.

## Left out

- Interest, fees, statements, loans and overdrafts.
- Wages by role or by hours worked: one wage a day per place, paid whether the staff member came in or not.
- An owner who takes money out of a till, or tops it up during a run.
- Fractional prices by card: a card sale needs a whole price above 0.
- Spawnfile export of accounts for deployed agents: banking runs in the browser world layer only.
