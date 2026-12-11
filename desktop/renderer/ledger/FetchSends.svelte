<script lang="ts">
  // What a fetch sends and to whom, as every Fetch asks before it allows one.
  import { copy } from '../../copy'
</script>

<p>{copy.reports.fetch.from}</p>
<p>{copy.reports.fetch.sent}</p>
<ul class="data">
  {#each copy.reports.fetch.data as one (one)}<li>{one}</li>{/each}
</ul>

<style>
  p {
    margin: 0;
  }

  /* What a fetch sends, a bullet each, under the words that say so. */
  .data {
    display: block;
    margin: 0;
    padding: 0 0 0 var(--space-4);
    list-style: disc;
  }

  .data li {
    display: list-item;
  }
</style>
