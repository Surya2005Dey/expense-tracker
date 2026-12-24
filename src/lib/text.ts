// Small text helpers shared by import, sync and the forms.

/** Drops what a database cannot store: NUL characters and halves of emoji. */
export const cleanText = (text: string) => text.replaceAll('\u0000', '').toWellFormed()

/** The first `count` characters, without cutting an emoji in two. */
export const clip = (text: string, count: number) => [...text].slice(0, count).join('')

/** Text split the way a person sees it, so a family emoji counts as one. */
export const characters = (text: string) => [...new Intl.Segmenter().segment(text)].map((part) => part.segment)
