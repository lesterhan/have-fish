<script lang="ts">
  // A spend's sentence, each part a chip: the parts that open are the caller's to draw, the rest
  // locked. A spend that moves more than one amount reads whole, saying where each part came from.
  import type { Snippet } from 'svelte'
  import { copy } from '../../copy'
  import type { ListedTransaction } from '../../shared/commands'
  import { rateText, todayIn } from '../format'
  import Chip from '../parts/Chip.svelte'
  import Day from '../parts/Day.svelte'
  import Money from '../parts/Money.svelte'
  import Path from '../parts/Path.svelte'
  import { canOpen } from './chips'
  import { arrivalsOf } from './joined'
  import {
    type Changable,
    chipIdOf,
    destinationOf,
    IN_FIGURES,
    paymentsOf,
    savedValues,
  } from './sentence'

  type Props = {
    transaction: ListedTransaction
    /** Starts its chips' ids, as the card's. */
    idPrefix: string
    /** A part that opens on this spend: its chip, drawn by the card; none, every part locked. */
    openable?: Snippet<[Changable, Snippet]> | undefined
  }
  let { transaction, idPrefix, openable }: Props = $props()

  const words = copy.spends.card
  const values = $derived(savedValues(transaction))
  /** A spend paid from more than one account, read only: each account it came from, and to. */
  const payments = $derived(paymentsOf(transaction.legs))
  const destination = $derived(destinationOf(transaction.legs))
  const arrivals = $derived(arrivalsOf(transaction, todayIn()))
</script>

{#if values}
  {#snippet part(name: Changable, face: Snippet)}
    {#if openable && canOpen(transaction, name)}{@render openable(name, face)}{:else}<Chip
        id={chipIdOf(idPrefix, name)}
        label={words.chip[name]}
        figures={IN_FIGURES.has(name)}
        locked
      >{@render face()}</Chip>{/if}
  {/snippet}

  {#snippet amountFace()}
    <Money
      of={{
        amount: transaction.simple?.amount ?? '',
        currency: transaction.simple?.currency ?? '',
      }}
      code
    />
  {/snippet}

  {#snippet descriptionFace()}
    {values.description || copy.spends.noDescription}
  {/snippet}

  {#snippet dateFace()}
    <Day date={values.date} />
  {/snippet}

  {#snippet toFace()}
    {#if transaction.toPath}
      <Path path={transaction.toPath} />
    {:else}
      <span>{copy.spends.write.unsorted}</span>
    {/if}
  {/snippet}

  {#snippet fromFace()}
    {#if transaction.fromPath}
      <Path path={transaction.fromPath} />
    {/if}
  {/snippet}

  {#snippet chargedFace()}
    {#if transaction.shape === 'awaiting'}
      {copy.spends.card.awaiting}
    {:else if transaction.charged}
      <Money of={transaction.charged} code />
    {/if}
  {/snippet}

  <p class="sentence">
    <span class="lead">{words.sentence.paid}</span>
    {@render part('amount', amountFace)}

    <span class="lead">{words.sentence.at}</span>
    {@render part('description', descriptionFace)}

    {#if transaction.fromPath}
      <span class="lead">{words.sentence.from}</span>
      {@render part('from', fromFace)}
    {/if}

    <span class="lead">{words.sentence.on}</span>
    {@render part('date', dateFace)}

    {#if transaction.to !== null}
      <span class="lead">{words.sentence.into}</span>
      {@render part('to', toFace)}
    {/if}
  </p>
  {#if transaction.charged && transaction.simple}
    <p class="sentence sub">
      <span class="lead">{words.sentence.with}</span>
      {@render part('charged', chargedFace)}
      {#if transaction.shape !== 'awaiting'}
        <span class="lead">{words.sentence.convertedAt}</span>
        <Chip label={words.chip.rate} figures locked>
          {rateText(transaction.charged, transaction.simple)}
        </Chip>
      {/if}
    </p>
  {/if}
{:else}
  <p class="sentence">
    <span class="lead">{words.sentence.paid}</span>
    <Chip label={words.chip.amount} figures locked>
      <Money of={transaction.amounts} code />
    </Chip>
    <span class="lead">{words.sentence.at}</span>
    <Chip label={words.chip.description} locked>
      {transaction.description || copy.spends.noDescription}
    </Chip>
    <span class="lead">{words.sentence.on}</span>
    <Chip label={words.chip.date} figures locked>
      <Day date={transaction.date} />
    </Chip>
    {#if destination}
      <span class="lead">{words.sentence.into}</span>
      <Chip label={words.chip.to} locked>
        <Path path={destination} />
      </Chip>
    {/if}
  </p>
  {#if payments.length > 0}
    <p class="sentence sub">
      <span class="lead">{words.sentence.with}</span>
      {#each payments as payment, i (payment.path + payment.money.currency)}
        {#if i > 0}<span class="lead">{words.sentence.and}</span>{/if}
        <Chip label={words.chip.amount} figures locked>
          <Money of={payment.money} code />
        </Chip>
        <span class="lead">{words.sentence.from}</span>
        <Chip label={words.chip.from} locked>
          <Path path={payment.path} />
        </Chip>
      {/each}
    </p>
  {/if}
  <p class="note">{words.notSimple}</p>
{/if}
{#each arrivals as line (line)}<p class="note">{line}</p>{/each}

<style>
  /* The sentence wraps; the plain words between chips are the leads. */
  .sentence {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--space-2);
    row-gap: var(--space-2);
    margin: 0;
  }

  .sub {
    margin-block-start: var(--space-2);
  }

  .note {
    margin: var(--space-2) 0 0;
  }
</style>
