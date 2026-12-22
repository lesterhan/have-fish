<script lang="ts">
  import { OPENING } from '@have-fish/core/own-accounts'
  import type { Mark } from '@have-fish/core/rate-for'
  import type { ShapeName } from '@have-fish/core/shapes'
  import { comparedAt, type Uncounted } from '@have-fish/core/spending'
  import { copy } from '../copy'
  import Button from '../renderer/parts/Button.svelte'
  import Chip from '../renderer/parts/Chip.svelte'
  import Composer from '../renderer/ledger/Composer.svelte'
  import Empty from '../renderer/parts/Empty.svelte'
  import Field from '../renderer/parts/Field.svelte'
  import Fold from '../renderer/parts/Fold.svelte'
  import Popover from '../renderer/parts/Popover.svelte'
  import Well from '../renderer/parts/Well.svelte'
  import Header from '../renderer/parts/Header.svelte'
  import Hint from '../renderer/parts/Hint.svelte'
  import Icon from '../renderer/parts/Icon.svelte'
  import Keys from '../renderer/parts/Keys.svelte'
  import Notice from '../renderer/parts/Notice.svelte'
  import Toast from '../renderer/parts/Toast.svelte'
  import Tabs from '../renderer/parts/Tabs.svelte'
  import Tooltip from '../renderer/parts/Tooltip.svelte'
  import Band from '../renderer/parts/Band.svelte'
  import Day from '../renderer/parts/Day.svelte'
  import Money from '../renderer/parts/Money.svelte'
  import Path from '../renderer/parts/Path.svelte'
  import PathPicker from '../renderer/ledger/PathPicker.svelte'
  import Postings from '../renderer/ledger/Postings.svelte'
  import Sidebar from '../renderer/shell/Sidebar.svelte'
  import SpendCard from '../renderer/ledger/SpendCard.svelte'
  import SpendList from '../renderer/ledger/SpendList.svelte'
  import SpendingTree from '../renderer/places/reports/SpendingTree.svelte'
  import { treeRows } from '../renderer/places/reports/report'
  import { spendActions } from '../renderer/ledger/spendActions'
  import Batch from '../renderer/ledger/Batch.svelte'
  import type { ListedPath, ListedTransaction } from '../shared/commands'
  import { PLACES, type Place } from '../renderer/shell/places'
  import { COLOURS, DURATIONS, RADII, SHADOWS, SPACE, TYPE } from './tokens'

  // Each part in each of its states. Hover, focus and pressed can't be drawn at rest: the capture
  // script shoots the Button section with each.
  let place = $state<Place>('ledger')
  let tipPlace = $state<HTMLElement>()
  let tipToggle = $state<HTMLElement>()
  const TODAY = '2026-11-05'
  // The places as tabs, so the strip needs no words of its own.
  const placeTabs = PLACES.map((id) => ({ id, label: copy.app.places[id] }))
  const cad = (amount: string) => ({ amount, currency: 'CAD' })
  const row = (
    id: string,
    date: string,
    amount: string,
    fromPath: string,
    toPath: string,
    description: string,
    shape: ShapeName = 'spend',
  ): ListedTransaction => ({
    id,
    date,
    description,
    shape,
    amounts: [cad(amount)],
    simple: cad(amount),
    from: fromPath.split(':').slice(1).join(':'),
    to: toPath.split(':').slice(1).join(':'),
    fromPath,
    toPath,
    legs: [],
    origin: { source: 'manual', at: Date.UTC(2026, 10, 5, 12, 40), here: true, file: null, line: null },
  })
  // Rest, selected, landed; money in and a move between my accounts.
  const ROWS = [
    row('a', TODAY, '16.76', 'liabilities:cibc:visa', 'expenses:health:pharmacy', 'Pharmacy'),
    row('b', TODAY, '15.93', 'liabilities:cibc:visa', 'expenses:food:restaurants', 'Lunch'),
    row('c', '2026-11-04', '200.00', 'assets:tangerine:chequing', 'assets:tangerine:savings', 'Put some away', 'transfer'),
    row('d', '2026-11-04', '26.32', 'liabilities:cibc:visa', 'expenses:home:supplies', 'Hardware store'),
    row('e', '2026-11-03', '40.00', 'income:sales', 'assets:wallet', 'Sold the old chair', 'income'),
  ]
  const POSTED: ListedTransaction = {
    ...row('p', TODAY, '35.00', 'liabilities:cibc:visa', 'expenses:food:restaurants', 'Cafe'),
    legs: [
      { amount: '35.00', currency: 'CAD', path: 'expenses:food:restaurants' },
      { amount: '-35.00', currency: 'CAD', path: 'liabilities:cibc:visa' },
    ],
  }
  // The batch under the line: the newest first, one on the sheet's today and one before it.
  const BATCH = { lines: ROWS.slice(1, 3), takenBack: [] }

  const DAY = 86_400_000
  /** Paths for the picker's states: used today, yesterday, days ago, and never. */
  const PATHS: ListedPath[] = [
    { id: 'food', path: 'expenses:food', kind: 'category', lastUsed: Date.now() },
    { id: 'coffee', path: 'expenses:food:coffee', kind: 'category', lastUsed: Date.now() - DAY },
    {
      id: 'groceries',
      path: 'expenses:food:groceries',
      kind: 'category',
      lastUsed: Date.now() - 3 * DAY,
    },
    {
      id: 'market',
      path: 'expenses:food:groceries:market',
      kind: 'category',
      lastUsed: Date.now() - 5 * DAY,
    },
    {
      id: 'restaurants',
      path: 'expenses:food:restaurants',
      kind: 'category',
      lastUsed: Date.now() - 4 * DAY,
    },
    { id: 'books', path: 'expenses:fun:books', kind: 'category', lastUsed: Date.now() - 9 * DAY },
    { id: 'visa', path: 'liabilities:cibc:visa', kind: 'card', lastUsed: Date.now() },
    { id: 'chequing', path: 'assets:tangerine:chequing', kind: 'bank', lastUsed: Date.now() },
  ]
  const loadPaths = async () => PATHS
  /** The sheet saves nothing: a bridge that never answers. */
  const actions = spendActions({ invoke: () => new Promise(() => {}) })
  let picked = $state('food:restaurants')
  const VARIANTS = ['primary', 'plain', 'quiet'] as const
  const value = (token: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(token).trim()

  // The tree's fixed weeks: food open, one child with a dash this week, and a row each of more,
  // less and same.
  const counted = (
    category: string,
    cents: number,
    mark: Mark = 'exact',
    uncounted?: Uncounted,
  ) => ({
    id: `${category}-${cents}`,
    category,
    cents,
    mark,
    ...(uncounted === undefined ? {} : { uncounted }),
  })
  const TREE_SHOWN = [
    counted('food:groceries', 5000),
    counted('food:coffee', 450, 'borrowed'),
    counted('food', 500),
    counted('transport', 3000, 'estimate'),
    counted('entertainment', 1000),
    counted('entertainment', 0, 'missing', { currency: 'JPY', cents: 150000 }),
  ]
  const TREE_BEFORE = [
    counted('food:groceries', 4476),
    counted('food:restaurants', 389),
    counted('food:coffee', 389),
    counted('transport', 3000),
    counted('entertainment', 2500),
  ]
  const TREE_ROWS = treeRows(TREE_SHOWN, TREE_BEFORE, new Set(['food']))
  const TREE_SUMS = comparedAt(TREE_SHOWN, TREE_BEFORE, '')
</script>

{#snippet card(t: ListedTransaction)}
  <SpendCard
    {actions}
    transaction={t}
    toOptions={[]}
    {loadPaths}
    onSaved={async () => {}}
    onclose={() => {}}
    onremove={() => {}}
    idPrefix="sheet-card"
  />
{/snippet}

<main>
  <h1>Parts</h1>

  <section aria-label="Keys">
    <h2>Keys</h2>
    <div class="line">
      <Keys action="newSpend" />
      <Keys action="showLedger" />
      <Keys action="addAccount" />
      <Keys action="remove" />
    </div>
  </section>

  <section aria-label="Icon">
    <h2>Icon: each one the app draws, at 14 and 12</h2>
    <div class="line">
      <Icon name="chevron-down" />
      <Icon name="folder-symlink" />
      <Icon name="chevron-down" size={12} />
      <Icon name="folder-symlink" size={12} />
    </div>
  </section>

  <section aria-label="Hint">
    <h2>Hint: a row's Enter, then R beside its cell, then Esc by ← All rates, with no icon</h2>
    <div class="line">
      <Hint key={copy.spends.list.enter} icon="chevron-down" word={copy.spends.list.details} />
      <Hint action="refile" icon="folder-symlink" word={copy.spends.list.refile} small />
      <Hint key={copy.reports.cards.esc.key} word={copy.reports.cards.esc.back} small />
    </div>
  </section>

  <section aria-label="Tooltip">
    <h2>Tooltip: a place's name and its keys, then a button's words alone</h2>
    <div class="tips">
      <span bind:this={tipPlace}><Icon name="list-details" /></span>
      <Tooltip for={tipPlace} text={copy.app.places.ledger} action="showLedger" open />
      <span bind:this={tipToggle}><Icon name="layout-sidebar-left-expand" /></span>
      <Tooltip for={tipToggle} text={copy.app.places.expand} open />
    </div>
  </section>

  <section aria-label="Button">
    <h2>Button: rest, then disabled; with and without keys</h2>
    {#each VARIANTS as variant (variant)}
      <div class="line">
        <Button {variant}>{copy.spends.composer.new}</Button>
        <Button {variant} action="addAccount">{copy.accounts.add}</Button>
        <Button {variant} disabled>{copy.spends.composer.new}</Button>
        <Button {variant} aria-disabled="true" action="remove">{copy.spends.card.remove}</Button>
      </div>
    {/each}
    <div class="line">
      <Button variant="quiet" key={copy.spends.card.esc}>{copy.spends.card.close}</Button>
      <Button variant="quiet" danger action="remove">{copy.spends.card.remove}</Button>
    </div>
  </section>

  <section aria-label="PathPicker">
    <h2>PathPicker: the trail, the parts under it, last used, and Create</h2>
    <div class="line">
      <PathPicker
        id="sheet-path"
        name="path"
        mode="to"
        {loadPaths}
        bind:text={picked}
        placeholder={copy.spends.write.unsorted}
        listLabel={copy.spends.write.toList}
        newOption={copy.spends.write.newCategory}
      />
    </div>
  </section>

  <section aria-label="Composer">
    <h2>Composer: first run, examples in the parts, then a line to fill</h2>
    <Composer
      {actions}
      open
      firstRun
      accounts={[]}
      assumedName={undefined}
      {loadPaths}
      onclose={() => {}}
      onsaved={async () => {}}
      onfresh={() => {}}
      forgetTyping={() => {}}
    />
    <h2 class="apart">The batch under it: the lines this opening wrote, newest first</h2>
    <div class="frame"><Batch batch={BATCH} today={TODAY} /></div>
  </section>

  <section aria-label="Postings">
    <h2>Postings: a balance check per currency and Copy, then the transaction as text</h2>
    <Postings transaction={POSTED} />
  </section>

  <section aria-label="Header">
    <h2>Header: title, a quiet line, one primary</h2>
    <div class="frame">
      <Header title={copy.app.places.accounts} line="4 accounts">
        <Button variant="primary" action="addAccount">{copy.accounts.add}</Button>
      </Header>
    </div>
  </section>

  <section aria-label="Tabs">
    <h2>Tabs: the first chosen, then the last</h2>
    <div class="frame">
      <Tabs
        id="sheet-first"
        title={copy.app.places.label}
        tabs={placeTabs}
        selected="ledger"
        onselect={() => {}}
      />
    </div>
    <div class="frame">
      <Tabs
        id="sheet-last"
        title={copy.app.places.label}
        tabs={placeTabs}
        selected="reports"
        onselect={() => {}}
      />
    </div>
  </section>

  <section aria-label="Notice">
    <h2>Notice</h2>
    <div class="frame">
      <Notice words={copy.errors.codes.UNEXPECTED} ondismiss={() => {}} />
    </div>
  </section>

  <section aria-label="Toast">
    <h2>Toast</h2>
    <div class="frame">
      <Toast words={copy.reports.fetch.allowed} ondismiss={() => {}} />
    </div>
    <div class="frame">
      <Toast
        words={copy.accounts.homeOffer.ask('CAD')}
        answers={{
          yes: copy.accounts.homeOffer.yes,
          no: copy.accounts.homeOffer.no,
          onyes: () => {},
        }}
        ondismiss={() => {}}
      />
    </div>
  </section>

  <section aria-label="Empty">
    <h2>Empty</h2>
    <div class="frame"><Empty>{copy.reports.tree.empty}</Empty></div>
  </section>

  <section aria-label="SpendingTree">
    <h2>SpendingTree: a week beside the one before; food open, a dash, and more, less and same, a guess wavy, a converted rate dotted, and yen it couldn't count under its figure</h2>
    <div class="frame"><SpendingTree
        rows={TREE_ROWS}
        sums={TREE_SUMS}
        currency="CAD"
        period={{ kind: 'week', thisOne: true }}
        selectedKey="category:food"
        onpick={() => {}}
        onselect={() => {}}
        ontoggle={() => {}}
        onfigure={() => {}}
        onflip={() => {}}
      /></div>
  </section>

  <section aria-label="Money">
    <h2>Money: out, in, between, another currency, with its code, several; in a column</h2>
    <div class="line">
      <Money of={cad('1234.50')} />
      <Money of={cad('40.00')} way="in" />
      <Money of={cad('200.00')} way="between" />
      <Money of={{ amount: '35.00', currency: 'EUR' }} />
      <Money of={cad('-32.69')} code />
      <Money of={[cad('10.00'), { amount: '1100', currency: 'JPY' }]} />
    </div>
    <div class="column">
      <Money of={cad('12.00')} column />
      <Money of={{ amount: '35.00', currency: 'EUR' }} column />
      <Money of={{ amount: '1500.00', currency: 'JPY' }} column />
    </div>
  </section>

  <section aria-label="Day">
    <h2>Day: this year, another, a band's today and yesterday, a run</h2>
    <div class="line">
      <Day date="2026-11-02" today={TODAY} />
      <Day date="2025-12-31" today={TODAY} />
      <Day date={TODAY} today={TODAY} band />
      <Day date="2026-11-04" today={TODAY} band />
      <Day date="2026-11-02" until="2026-11-08" today={TODAY} />
    </div>
  </section>

  <section aria-label="Chip">
    <h2>A chip: rest, locked, just saved, changing, refused</h2>
    <div class="line">
      <Chip label="Amount" figures><Money of={cad('15.93')} code /></Chip>
      <Chip label="From" locked><Path path="liabilities:cibc:visa" /></Chip>
      <Chip label="Date" figures saved><Day date={TODAY} today={TODAY} /></Chip>
      <Chip label="Amount" figures changing>
        {#snippet editor()}<input value="15.93" aria-label="Amount" />{/snippet}
        <Money of={cad('15.93')} code />
      </Chip>
      <Chip label="Amount" figures changing error={copy.errors.codes.AMOUNT_INVALID}>
        {#snippet editor()}<input value="15.9x" aria-label="Amount" aria-invalid="true" />{/snippet}
        <Money of={cad('15.93')} code />
      </Chip>
    </div>
  </section>

  <section aria-label="Path">
    <h2>Path: each root's tag</h2>
    <div class="line">
      <Path path="assets:tangerine:chequing" />
      <Path path="liabilities:cibc:visa" />
      <Path path="expenses:food:restaurants" />
      <Path path="income:salary" />
      <Path path={OPENING.path} />
    </div>
  </section>

  <section aria-label="Band">
    <h2>Band: a day and its net; a root and what it comes to, then saying its code</h2>
    <div class="frame"><Band date={TODAY} today={TODAY} net={[cad('-32.69')]} /></div>
    <div class="frame"><Band net={[cad('12276.65')]}><Path path="assets" /></Band></div>
    <div class="frame"><Band net={[cad('12276.65')]} code><Path path="assets" /></Band></div>
  </section>

  <section aria-label="Field">
    <h2>Field: a text input at rest, then refused (focused, its line is solid in the accent)</h2>
    <div class="frame">{@render amount('field-rest')}</div>
    <div class="frame">
      <Field id="field-refused" label="Rate" error="Can't read this rate. Use a decimal number." figures>
        {#snippet children(describedby)}<input
            id="field-refused"
            value="abc"
            aria-describedby={describedby}
          />{/snippet}
      </Field>
    </div>
  </section>

  <section aria-label="Well">
    <h2>Well: a section set into what holds it</h2>
    <div class="frame"><Well>{@render amount('well')}</Well></div>
  </section>

  <section aria-label="Popover">
    <h2>Popover: opaque, then glass over words it blurs</h2>
    <div class="frame"><Popover><p class="pop">An opaque popover</p></Popover></div>
    <div class="frame behind">
      <span aria-hidden="true">Words behind the glass, blurred through it</span>
      <Popover glass><p class="pop">A glass popover</p></Popover>
    </div>
  </section>

  <section aria-label="Fold">
    <h2>Fold: a question folded, then opened on its field</h2>
    <div class="frame"><Fold summary="How much is in it today?">{@render amount('fold-closed')}</Fold></div>
    <div class="frame">
      <Fold summary="How much is in it today?" open>{@render amount('fold-open')}</Fold>
    </div>
  </section>

  <section aria-label="Rows">
    <h2>Rows: rest, selected, landed; in and between</h2>
    <div class="frame rows">
      <SpendList
        transactions={ROWS}
        selectedId="b"
        landed={new Set(['e'])}
        onselect={() => {}}
        opened={null}
        details={card}
        onopen={() => {}}
        onclose={() => {}}
        onremove={() => {}}
        onrefile={async () => {}}
        {loadPaths}
        label="Rows"
        idPrefix="sheet"
      />
    </div>
  </section>

  <section aria-label="Rows on glass">
    <h2>Rows on glass: no rules, bands tinted darker, a day's first row selected under its band</h2>
    <div class="frame rows glass" data-glass>
      <SpendList
        transactions={ROWS}
        selectedId="c"
        onselect={() => {}}
        opened={null}
        details={card}
        onopen={() => {}}
        onclose={() => {}}
        onremove={() => {}}
        onrefile={async () => {}}
        {loadPaths}
        label="Rows on glass"
        idPrefix="sheet-glass"
      />
    </div>
  </section>

  <section aria-label="Card">
    <h2>Card: a row open, its details lifted with it, its fields; the rest stepped back</h2>
    <div class="frame card">
      <SpendList
        transactions={ROWS}
        selectedId="d"
        onselect={() => {}}
        opened="d"
        details={card}
        onopen={() => {}}
        onclose={() => {}}
        onremove={() => {}}
        onrefile={async () => {}}
        {loadPaths}
        label="Open"
        idPrefix="sheet-open"
      />
    </div>
  </section>

  {#snippet amount(id: string)}
    <Field {id} label="Amount" figures>
      {#snippet children(describedby)}<input {id} value="1,234.56" aria-describedby={describedby} />{/snippet}
    </Field>
  {/snippet}

  <section aria-label="Sidebar">
    <h2>Sidebar, a place current, then collapsed</h2>
    <div class="sidebar"><Sidebar current={place} ongo={(p) => (place = p)} /></div>
    <div class="sidebar"><Sidebar current={place} ongo={(p) => (place = p)} collapsed /></div>
  </section>

  <section aria-label="Type">
    <h2>Type</h2>
    {#each TYPE as t (t)}
      <div class="row">
        <code>{t}</code>
        <span style:font-size="var({t})">Groceries 1,234.50</span>
      </div>
    {/each}
  </section>

  <section aria-label="Colours">
    <h2>Colours</h2>
    <div class="swatches">
      {#each COLOURS as c (c)}
        <figure>
          <div class="swatch" style:background="var({c})"></div>
          <figcaption><code>{c}</code></figcaption>
        </figure>
      {/each}
    </div>
  </section>

  <section aria-label="Space and radius">
    <h2>Space and radius</h2>
    {#each SPACE as s (s)}
      <div class="row">
        <code>{s}</code>
        <span class="bar" style:inline-size="var({s})"></span>
      </div>
    {/each}
    <div class="boxes">
      {#each RADII as r (r)}
        <figure>
          <div class="box" style:border-radius="var({r})"></div>
          <figcaption><code>{r}</code></figcaption>
        </figure>
      {/each}
    </div>
  </section>

  <section aria-label="Shadows">
    <h2>Shadows</h2>
    <div class="boxes">
      {#each SHADOWS as s (s)}
        <figure>
          <div class="box lifted" style:box-shadow="var({s})"></div>
          <figcaption><code>{s}</code></figcaption>
        </figure>
      {/each}
    </div>
  </section>

  <section aria-label="Motion">
    <h2>Motion</h2>
    {#each DURATIONS as d (d)}
      <div class="row"><code>{d}</code><span>{value(d)}</span></div>
    {/each}
  </section>
</main>

<style>
  main {
    display: grid;
    gap: var(--space-8);
    padding: var(--space-6);
  }

  h1 {
    margin: 0;
    font-family: var(--font-serif);
    font-size: var(--text-title);
    font-weight: var(--weight-strong);
  }

  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-quiet);
    font-weight: var(--weight-label);
    color: var(--color-muted);
  }

  h2.apart {
    margin-block-start: var(--space-6);
  }

  /* Each icon on its own row, the tooltip held open to its right. */
  .tips {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    padding-block: var(--space-2);
  }

  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-block-end: var(--space-2);
  }

  /* Amounts one under another, right-aligned, as a list's Amount column draws them. */
  .column {
    display: grid;
    justify-items: end;
    inline-size: max-content;
  }

  .frame {
    max-inline-size: 40rem;
    padding: var(--space-3);
    border: var(--border-width) dashed var(--color-rule);
  }

  /* Glass needs something under it: a line of words the popover sits half over. */
  .behind {
    display: grid;
  }

  .behind > :global(*) {
    grid-area: 1 / 1;
  }

  .behind > :global(.popover) {
    margin-inline-start: 6rem;
  }

  .pop {
    margin: 0;
    padding: var(--space-2);
  }

  .rows,
  .card {
    display: grid;
    max-inline-size: 60rem;
    block-size: 16rem;
  }

  .card {
    block-size: 30rem;
  }

  .glass {
    background: var(--color-glass);
    backdrop-filter: var(--glass-filter);
  }

  .sidebar {
    display: flex;
    block-size: 14rem;
  }

  .row {
    display: grid;
    grid-template-columns: 12rem 1fr;
    align-items: center;
    gap: var(--space-4);
    min-block-size: var(--row);
  }

  code {
    font-family: var(--font-code);
    font-size: var(--text-small);
    color: var(--color-muted);
  }

  .swatches,
  .boxes {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }

  figure {
    display: grid;
    gap: var(--space-1);
    margin: 0;
  }

  .swatch {
    inline-size: 7rem;
    block-size: var(--space-8);
    border: var(--border-width) solid var(--color-rule);
    border-radius: var(--radius-chip);
  }

  .bar {
    block-size: var(--space-2);
    background: var(--color-bar);
  }

  .box {
    inline-size: 7rem;
    block-size: 4rem;
    border: var(--border-width) solid var(--color-border);
    background: var(--color-background);
  }

  .lifted {
    margin: var(--space-2);
    border-radius: var(--radius-card);
  }
</style>
