"use client";

export default function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-3" onClick={onClose}>
      <div
        className="bg-stone-900 border border-white/10 rounded-2xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-5 space-y-3 text-sm text-stone-300"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-stone-100">How to play 14</h2>
          <button onClick={onClose} className="text-stone-400 hover:text-white text-xl leading-none px-2">
            ×
          </button>
        </div>
        <p>
          A Lebanese rummy game for 2–4 players with two decks and two jokers. Get rid of your cards by laying
          them down in melds. The <b>lowest score</b> wins.
        </p>
        <h3 className="font-semibold text-amber-400">Your turn</h3>
        <ol className="list-decimal pl-5 space-y-1">
          <li>
            <b>Draw</b> from the deck — or take the top <b>discard</b>, but only if you can use it in a meld
            straight away.
          </li>
          <li>
            <b>Meld</b> if you can (see below) and add cards to melds on the table.
          </li>
          <li>
            <b>Discard</b> one card. You always end your turn by discarding, so you can never lay down your
            whole hand — your last card goes on the discard pile.
          </li>
        </ol>
        <h3 className="font-semibold text-amber-400">Melds</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <b>Set:</b> 3 or 4 cards of the same rank in different suits.
          </li>
          <li>
            <b>Run:</b> 3–13 cards of the same suit in order. The Ace can be low (A-2-3) or high (Q-K-A), but a
            run can't wrap around.
          </li>
          <li>
            <b>Joker:</b> stands in for any card, one joker per meld. Once you've opened, you can swap a real
            card from your hand for a joker on the table (the card must be the one it stands in for) — but you
            must use that joker in a meld right away.
          </li>
          <li>
            Your <b>first meld</b> must total <b>51+ points</b> (all melds you lay down that turn count).
            Ace = 11, J/Q/K = 10, others face value.
          </li>
          <li>
            Once you've opened, you can add cards to <b>any</b> player's melds — extend runs, or complete a set
            of 4.
          </li>
        </ul>
        <h3 className="font-semibold text-amber-400">Scoring</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            Whoever goes out scores <b>−30</b>. Everyone else scores the value of the cards left in their hand
            (Joker = 25).
          </li>
          <li>
            Open <i>and</i> go out in a single turn without adding to anyone else's melds: <b>−60</b>, and
            everyone else's points are <b>doubled</b>.
          </li>
          <li>
            The match ends when someone reaches the target (201 classic, or 101 for a shorter match). The
            lowest score wins. You can also end the match early between rounds.
          </li>
        </ul>
        <p className="text-xs text-stone-500">
          Tip: tap cards to select them, and drag them (or use the ◀ ▶ buttons) to arrange your hand your way. Select 3+ and press Meld, select one card then tap a meld to add to
          it, select one card and press Discard. Made a mistake? Undo resets your turn's melds.
        </p>
      </div>
    </div>
  );
}
