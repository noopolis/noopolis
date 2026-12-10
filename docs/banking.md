# Banking

Banking is a simulation package. Installed, every agent has a bank account, debit and credit cards become items an
agent may start with, cash machines and card payments become place bundles, and every phone banks. Removed, none of
it runs; the cards agents hold stay valid items that nothing offers any more.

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
   defaults. An account holds a balance and, for the credit card, a debt and a limit. A place paid by card gets a till
   (`place:<id>`). Rules (`bundles/bank.ts`): no overdraft, a credit card never goes past its limit, paying off never
   goes past the debt, sums are whole and above 0.
4. **Actions are data.** The bundle format gained, per action: `shows` (items shown, not used up: "debit card"),
   `moves` (money from `cash`, `account`, `debit` or `credit` to `cash`, `account`, `credit`, `person` or `place`, a
   `sum` and an optional `max`) and `tells: balance`. An action name may hold `{amount}` and `{person}`, which the
   agent fills in ("withdraw 20", "transfer 15 to @max"). A bundle may name the `package` that provides it; it is
   offered and run only while that package is installed. No place has code of its own.
5. **Bundles.** `cash-machine` (withdraw, deposit, check balance, with a debit card shown; a cap per withdrawal),
   `card-payments` (a place that takes cards: pay a sum by debit or credit card into its till; its staff are woken)
   and `phone-banking`, which the package adds to every phone (`packageItemBundles`): check balance, transfer to a
   person, pay off the card.
6. **Every body, one path.** The `use` verb (LLM bodies) and the mechanical bank errand both go through `useThing`
   (`builder/scripts/society-use.ts`). A mechanical body standing where a machine pays out cash, holding under 10,
   takes cash out: fixed rules take 20, seeded rules draw the sum from the run's seed.
7. **Truth vs observation.** The wake never shows a balance; an agent learns it by checking (machine or phone).
8. **Replay.** Every move is a `bank` entry in the world record (agent, from, to, sum, party).
   `replayAccounts(opening, record)` rebuilds every account from the record alone with the same `accountChange`,
   and refuses a record that breaks the rules.
9. **Editor.** Cards show in the inventory with their own icons (`card`, `credit`). The agent's Tools tab shows a Bank
   section only while Banking is installed: opening balance, debit and credit card switches (which add and remove the
   card items) and the credit limit.

## Live edits and loadouts

- **Live edits:** while a run plays, the agent's Live tab shows its items, its balance and card debt, and its cards.
  An operator may give or take an item, change a count, or switch a card on or off; the balance is read-only. Every
  edit reaches the running world at once, for fixed, seeded and model bodies alike, and is an `edit` entry in the
  world record (by `operator`, the change and the holding it leaves). Changes the run makes by itself (use, hand,
  take, a bank move) are `holding` entries, so a timeline replay reads the holding of its moment from the record
  (`holdingAt`), read-only. Starting values in the Tools tab stay as they are.
- **Loadouts:** saving an agent keeps its items and `person.bank`; adding it to a city brings them along. Without
  Banking the city neither shows nor runs its cards or account (`supportedItems`); they stay on the agent and come
  back once the package is installed.

## Left out

- Interest, fees, statements, loans and overdrafts.
- Card payments at a `machine` bundle (it still takes cash); a place takes cards by carrying `card-payments`.
- Spawnfile export of accounts for deployed agents: banking runs in the browser world layer only.
- Mechanical bodies pay only cash at counters; only their cash errand uses the bank.
