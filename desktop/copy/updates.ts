// Updates' words: the offer's dialog, its download, and a failed download.

export const updates = {
  title: 'Update have-fish',
  offer: (version: string) => `have-fish ${version} is out.`,
  noNotes: "This release doesn't say what changed.",
  update: 'Update and restart',
  later: 'Later',
  downloading: (version: string) => `have-fish: downloading ${version}…`,
  failed: {
    title: "have-fish couldn't update",
    message:
      "The new version didn't download. Nothing was changed, and have-fish will ask again at the next launch.",
  },
}
