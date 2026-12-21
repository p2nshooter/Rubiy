// Title and story of a work in one language. The texts in src/locales/works/<lang>.js are the edited, consistent
// versions (all translated from the English reference); the studio's own text in R2 is used only for works that are
// not there yet (new works), then English.
import { WORKS } from './locales/index.js';

export const workTitle = (w, lang) => WORKS[lang]?.[w.id]?.[0]
  || (typeof w.title === 'object' && w.title ? w.title[lang] || WORKS.en?.[w.id]?.[0] || w.title.en || w.title.de : w.title || WORKS.en?.[w.id]?.[0] || '')
  || '';
export const workStory = (w, lang) => WORKS[lang]?.[w.id]?.[1] || w.story?.[lang] || WORKS.en?.[w.id]?.[1] || w.story?.en || w.story?.de || '';
