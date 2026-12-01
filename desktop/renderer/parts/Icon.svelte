<script lang="ts">
  // One of `renderer/icons/`, drawn in the ink around it: the SVG is a mask over currentColor, so
  // it follows the theme and the row's state with nothing to tune. Decorative: the words or the
  // label of what it sits in say what it means.
  const URLS = import.meta.glob<string>('../icons/*.svg', {
    eager: true,
    query: '?url',
    import: 'default',
  })

  let { name, size = 14 }: { name: string; size?: number } = $props()

  const url = $derived(URLS[`../icons/${name}.svg`])
</script>

<span
  class="icon"
  style:inline-size="{size}px"
  style:block-size="{size}px"
  style:mask-image={url ? `url('${url}')` : undefined}
  aria-hidden="true"
></span>

<style>
  .icon {
    display: inline-block;
    flex: none;
    vertical-align: middle;
    background-color: currentColor;
    mask-size: contain;
    mask-repeat: no-repeat;
    mask-position: center;
  }
</style>
