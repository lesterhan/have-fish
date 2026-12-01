# Icons

[Tabler Icons](https://tabler.io/icons), outline style, under the MIT licence in
`../public/licenses/tabler-icons.txt`. Draw one with `<Icon name="pencil" />` (`../parts/Icon.svelte`).

To add one, copy its file from `icons/outline/` in
[tabler/tabler-icons](https://github.com/tabler/tabler-icons), keep its name, and drop the
comment above `<svg>`. Only icons the app draws live here; `icons.test.ts` checks each one is a
self-contained drawing.
