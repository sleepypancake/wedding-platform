// Картинки сайта: вырезки из акварельных «листов» макета, по одной на файл (ADR-05).
// width и height — размер на телефоне в px.
export const ART = {
  coupe: { src: '/art/coupe.webp', width: 132, height: 207 },
  rings: { src: '/art/rings.webp', width: 188, height: 181 },
  flutes: { src: '/art/flutes.webp', width: 152, height: 243 },
  lemons: { src: '/art/lemons.webp', width: 172, height: 225 },
  hydrangea: { src: '/art/hydrangea.webp', width: 148, height: 229 },
  bow: { src: '/art/bow.webp', width: 172, height: 165 },
  cake: { src: '/art/cake.webp', width: 177, height: 265 },
  bouquet: { src: '/art/bouquet.webp', width: 214, height: 257 },
  church: { src: '/art/church.webp', width: 351, height: 326 },
  palette: { src: '/art/palette.webp', width: 349, height: 58 },
  dresses: { src: '/art/dresses.webp', width: 356, height: 105 },
  suits: { src: '/art/suits.webp', width: 356, height: 137 },
  glasses: { src: '/art/glasses.webp', width: 170, height: 187 },
} as const;

export type ArtName = keyof typeof ART;

// Ширина пустого места под картинку в строке без картинки: как у средней картинки набора
export const EMPTY_ART_WIDTH = 150;
