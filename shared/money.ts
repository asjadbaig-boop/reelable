// Amounts the way they are written in India: ₹3,000 and ₹1,25,000. Only the writing changes, never the amount or a word.

/** "125000" becomes "1,25,000": first three digits from the right, then always two. */
const grouped = (digits: string) => digits.replace(/\D/g, "").replace(/^0+(?=\d)/, "").replace(/(\d)(?=(\d\d)+\d$)/g, "$1,");
const rupees = (whole: string, rest = "") => `₹${grouped(whole)}${rest}`;

const NUMBER = String.raw`(\d[\d,]*)(\.\d{1,2})?(?![\d.]*\d)`;
/** An amount that says itself that it is money: "Rs 500", "₹500/-", "500 rupees". */
const MARKED = new RegExp(String.raw`(?:₹|\b(?:rs|inr)\b\.?|\brs\.?(?=\d))\s*${NUMBER}(?:\s*/-)?|(?<![\d.,])${NUMBER}\s*(?:/-|₹|(?:rupees?|rs|inr)\b\.?)`, "gi");
/** Puts every such amount in a text into the Indian form. A number without a mark is left alone, because it can be anything: "Buy 1 Get 1 Free". */
export const moneyText = (text: string) => text.replace(MARKED, (_, a, b, c, d) => a ? rupees(a, b) : rupees(c, d));

const AMOUNT = String.raw`(?:(?:₹|rs\.?|inr)\s*)?${NUMBER}(?:\s*(?:/-|₹|rupees?|rs\.?|inr))?`;
const PRICE = new RegExp(String.raw`^((?:from|starting(?: at| from)?|only|just|at|now)\s+)?${AMOUNT}(?:(\s*(?:-|–|to)\s*)${AMOUNT})?(\s*(?:only|onwards?|each|(?:per|/)\s?[a-z]+))?$`, "i");
/** What the owner typed as the price. Here a bare number is an amount too: "3000", "3000/-" and "Rs 3000" all become "₹3,000". */
export function priceText(typed: string): string {
  const text = typed.trim().replace(/\s+/g, " "), m = PRICE.exec(text);
  if (!m) return moneyText(text);
  const [, before = "", a, b, to, c, d, after = ""] = m;
  return `${before}${rupees(a, b)}${to ? `${to}${rupees(c, d)}` : ""}${after}`;
}

const CURRENCY = /^(?:₹|rs\.?|inr|rupees?)$/i;
/** The same for single words of a caption. Every word stays, so it keeps its own time: "3000 rupees" becomes "3,000 rupees". */
export const moneyWords = (words: string[]) => words.map((w, i) => {
  const m = /^(₹|rs\.?)?(\d[\d,]*)(\.\d{1,2})?(\/-)?$/i.exec(w);
  if (!m) return w;
  if (m[1] || m[4]) return rupees(m[2], m[3]);
  return CURRENCY.test(words[i + 1] ?? "") || /^(?:₹|rs\.?|inr)$/i.test(words[i - 1] ?? "") ? `${grouped(m[2])}${m[3] ?? ""}` : w;
});

/** Every amount of money in a text, as numbers. */
export const amountsIn = (text: string) => [...moneyText(text).matchAll(/₹([\d,]+(?:\.\d+)?)/g)].map((m) => Number(m[1].replaceAll(",", "")));

const paise = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** What the AI services cost: "₹4.91". */
export const costText = (inr: number) => `₹${paise.format(inr)}`;
