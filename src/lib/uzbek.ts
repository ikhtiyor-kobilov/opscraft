/**
 * The texts in the source are typed with a plain apostrophe. On screen Uzbek has
 * two different signs: ‘ belongs to the letters o‘ and g‘, ’ separates sounds.
 */
export const uzbek = (text: string) => text.replace(/([oOgG])'(?=\p{L}|[\s.,:;!?)]|$)/gu, "$1‘").replace(/(\p{L})'(?=\p{L})/gu, "$1’");

/** For comparing what is typed with what is shown: nobody types ‘ on a plain keyboard. */
export const plain = (text: string) => text.toLowerCase().replace(/['‘’ʻʼ`]/g, "");
