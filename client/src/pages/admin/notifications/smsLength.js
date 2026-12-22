// The characters a plain SMS can hold. Anything else (₹, emoji, Hindi) makes
// the whole message Unicode, which fits far fewer characters.
const GSM = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
/** How many SMS a text is charged as: { plain, length, parts }. */
export const measureSms = (text) => {
  const plain = GSM.test(text);
  const length = plain ? text.length + (text.match(/[\^{}\\[~\]|€]/g)?.length ?? 0) : text.length;
  const [single, multi] = plain ? [160, 153] : [70, 67];
  return { plain, length, parts: length <= single ? 1 : Math.ceil(length / multi) };
};
