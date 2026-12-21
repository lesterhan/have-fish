// Updates' words: the offer, its download, asking to restart, and a failed download or install.

export const updates = {
  title: 'Update have-fish',
  offer: (version: string) => `have-fish ${version} is out.`,
  noNotes: "This release doesn't say what changed.",
  update: 'Update and restart',
  later: 'Later',
  downloading: (version: string) => `have-fish: downloading ${version}…`,
  ready: (version: string) => `have-fish ${version} is ready.`,
  readyDetail:
    'Restart now to run it. Later keeps the download, and have-fish will ask again at the next launch.',
  restart: 'Restart now',
  failed: {
    title: "have-fish couldn't update",
    download:
      "The new version didn't download. Nothing was changed, and have-fish will ask again at the next launch.",
    install:
      "The new version downloaded, but have-fish couldn't put it in place of this one. It will ask again at the next launch.",
  },
}
