/**
 * jim-learn/kit/films: the narrated film at the top of a lesson. FilmPlayer plays one; the stage tools
 * (Scene, T, Draw, enter, glide…) draw it as a pure function of the audio clock; FilmSheet is the dev-only
 * contact sheet `jim-learn-films frames` screenshots. A course's films live in src/films/<chapter>/<lesson>/.
 */
export * from "./stage.tsx"
export { FilmPlayer } from "./FilmPlayer.tsx"
export { FilmSheet } from "./FilmSheet.tsx"
