import assert from "node:assert/strict";
import { test } from "node:test";
import { amountsIn, moneyText, moneyWords, priceText } from "../money.ts";

test("a price is written the Indian way, however it was typed", () => {
  for (const [typed, shown] of [["3000", "₹3,000"], ["3000/-", "₹3,000"], ["Rs 3000", "₹3,000"], ["Rs.3000/-", "₹3,000"], ["rs3000", "₹3,000"], ["₹3000", "₹3,000"], ["₹ 3,000", "₹3,000"], ["₹3,000", "₹3,000"], ["3000 rupees", "₹3,000"],
    ["INR 125000", "₹1,25,000"], ["12500000", "₹1,25,00,000"], ["999", "₹999"], ["99.50", "₹99.50"], ["1,25,000", "₹1,25,000"], ["3000 only", "₹3,000 only"], ["From 3000", "From ₹3,000"], ["starting at Rs 999", "starting at ₹999"],
    ["500-1000", "₹500-₹1,000"], ["Rs 500 to 1000", "₹500 to ₹1,000"], ["250 per metre", "₹250 per metre"], ["250/metre", "₹250/metre"], ["  3000  ", "₹3,000"], ["", ""]])
    assert.equal(priceText(typed), shown, typed);
});

test("nothing is guessed: what is not clearly an amount stays as it was typed", () => {
  for (const t of ["Free", "5k", "Model 5000", "2 for 3000", "3000 for 2 pieces", "Ask for the price", "10% off", "1.5.2000", "3000 4000"]) assert.equal(priceText(t), t);
  assert.equal(priceText("Model 5000 at Rs 30000"), "Model 5000 at ₹30,000");
});

test("in an offer only what is marked as money changes", () => {
  assert.equal(moneyText("Buy 1 Get 1 Free"), "Buy 1 Get 1 Free");
  assert.equal(moneyText("Flat Rs 1500 off above ₹10000"), "Flat ₹1,500 off above ₹10,000");
  assert.equal(moneyText("50% off, 2000 pieces only"), "50% off, 2000 pieces only");
  assert.equal(moneyText("Colours 12, 1500 rupees each"), "Colours 12, ₹1,500 each");
  assert.equal(moneyText("Offers 2026"), "Offers 2026");
});

test("caption words keep their number and their place", () => {
  assert.deepEqual(moneyWords(["only", "3000", "rupees"]), ["only", "3,000", "rupees"]);
  assert.deepEqual(moneyWords(["Rs", "125000"]), ["Rs", "1,25,000"]); assert.deepEqual(moneyWords(["₹3000"]), ["₹3,000"]);
  assert.deepEqual(moneyWords(["since", "2015", "in", "2000", "shops"]), ["since", "2015", "in", "2000", "shops"]);
});

test("amounts are found for the comparison with the typed price", () => {
  assert.deepEqual(amountsIn("it costs 3,000 rupees, not ₹2500, for 12 pieces"), [3000, 2500]); assert.deepEqual(amountsIn("Buy 1 Get 1"), []);
});
