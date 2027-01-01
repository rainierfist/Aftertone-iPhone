// Some covers reach the catalogue with a frame around them that the released album does not have. Such a one is looked
// up where it is official (see `unframe` in pictures.js), and from then on stands in for the other wherever it is shown.
const better = $state(JSON.parse(localStorage.getItem('covers-2') ?? '{}')) // by the mark of the framed one; '' when the album does look like that

export const markOf = (url) => url?.match(/\/images\/cover\/([0-9a-f]+)\//)?.[1]
export const settled = (mark) => mark in better
export const official = (url) => better[markOf(url)] || url
export function keepCover(mark, url) {
  better[mark] = url
  localStorage.setItem('covers-2', JSON.stringify(better))
}
