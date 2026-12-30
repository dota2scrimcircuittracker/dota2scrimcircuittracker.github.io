import test from "node:test";
import assert from "node:assert/strict";
import { shouldShowCupNotice, timeLeft, closesText, delayText } from "../public/lib/cup-notice.js";
import { CUP } from "../public/lib/arcana-cup.js";

const DAY = 864e5;

test("cup notice shows until dismissed for the visit, only while entries are open", () => {
  assert.equal(shouldShowCupNotice(CUP.votingAt - DAY, false), true);
  assert.equal(shouldShowCupNotice(CUP.votingAt - DAY, true), false);
  assert.equal(shouldShowCupNotice(CUP.votingAt, false), false);
  assert.equal(shouldShowCupNotice(CUP.votingAt + DAY, false), false);
});

test("cup notice counts whole days left", () => {
  assert.equal(timeLeft(CUP.votingAt - 6.5 * DAY), "7 days left");
  assert.equal(timeLeft(CUP.votingAt - 1.5 * DAY), "2 days left");
  assert.equal(timeLeft(CUP.votingAt - DAY), "Last day");
  assert.equal(timeLeft(CUP.votingAt - 3600e3), "Last day");
});

test("the close is shown in Eastern time", () => {
  assert.match(closesText({ votingAt: Date.UTC(2027, 0, 1, 5) }), /^Fri, Jan 1,? (at )?12\sAM ET$/);
});

test("the delay names the new close", () => {
  assert.equal(CUP.votingAt, Date.parse("2027-01-06T00:00:00-05:00"));
  assert.match(delayText(), /^Arcana Cup 2 is pushed back 5 days\. Entries now close Wed, Jan 6,? (at )?12\sAM ET/);
});
