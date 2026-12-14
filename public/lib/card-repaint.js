// Which saved design a card on the page takes when your collection changes (lib/cosmetics.js and the
// collection's Save). A card tagged with a slot takes that slot's design; an untagged card is your
// main card and takes your equipment. A frozen card (an Arcana card, parts/collection.js
// mountRatings) keeps the design it was drawn with: null means leave it alone. A Twin Card's back
// follows its front: the back of the design the front takes, and left alone where the front is (a cup
// entry, which has no data-pick).
export function repaintDesign(card, state) {
  const d = card?.dataset ?? {};
  if (d.frozen != null) return null;
  if (card?.classList?.contains('ft-twin-b')) {
    const front = card.previousElementSibling;
    return front?.dataset.pick != null ? repaintDesign(front, state)?.twin?.design ?? null : null;
  }
  if (d.designSlot != null) return state?.cardDesigns?.[Number(d.designSlot)] ?? state?.equipment ?? null;
  return state?.equipment ?? null;
}
