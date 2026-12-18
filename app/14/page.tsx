"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { generateRoomCode } from "@/lib/supabase/gameRepository";
import { createFourteenRoom } from "@/lib/fourteen/repository";
import { createLobby, setSeatKind, startMatch } from "@/lib/fourteen/engine";
import { FourteenState } from "@/lib/fourteen/types";
import { isMockMode } from "@/lib/supabase/client";
import RulesSheet from "@/components/fourteen/RulesSheet";

export default function FourteenHome() {
  const router = useRouter();
  const [name, setName] = useState(() =>
    typeof window !== "undefined" ? localStorage.getItem("mahbusa_player_name") ?? "" : ""
  );
  const [players, setPlayers] = useState(2);
  const [target, setTarget] = useState(101);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rules, setRules] = useState(false);

  const create = async (vsComputer: boolean) => {
    const playerName = name.trim() || "Player 1";
    setBusy(true);
    setError(null);
    try {
      const roomCode = generateRoomCode();
      const clientId = crypto.randomUUID();
      let state: FourteenState = createLobby(playerName, clientId, players, target);
      if (vsComputer) {
        for (let i = 1; i < players; i++) {
          const r = setSeatKind(state, i, "bot");
          if (r.ok) state = r.value;
        }
        const started = startMatch(state);
        if (started.ok) state = started.value;
      }
      await createFourteenRoom(roomCode, state);
      sessionStorage.setItem(`fourteen_client_${roomCode}`, clientId);
      localStorage.setItem("mahbusa_player_name", playerName);
      router.push(`/14/${roomCode}`);
    } catch {
      setError("Could not create the game. Please try again.");
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-stone-950 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-7 text-center">
        <div className="space-y-3">
          <div className="flex justify-center gap-1 text-3xl select-none">
            <span>🃏</span>
            <span>♠️</span>
            <span>♥️</span>
          </div>
          <h1 className="text-6xl font-extrabold tracking-tight text-stone-100">14</h1>
          <p className="text-stone-400 text-lg leading-snug">
            The Lebanese rummy card game.
            <br />
            Play the computer or your family.
          </p>
        </div>

        <div className="bg-stone-900 rounded-2xl border border-white/10 p-5 shadow-2xl space-y-4 text-left">
          <input
            className="w-full bg-stone-800 border border-white/10 rounded-xl px-4 py-3 text-stone-100 placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
            placeholder="Your name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={30}
          />

          <div>
            <p className="text-xs text-stone-400 mb-1.5">Players</p>
            <div className="grid grid-cols-3 gap-2">
              {[2, 3, 4].map((n) => (
                <button
                  key={n}
                  onClick={() => setPlayers(n)}
                  className={`py-2 rounded-lg text-sm font-semibold transition ${
                    players === n ? "bg-amber-700 text-white" : "bg-stone-800 text-stone-300 hover:bg-stone-700"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs text-stone-400 mb-1.5">Match length</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { v: 101, label: "Short · 101" },
                { v: 201, label: "Classic · 201" },
              ].map((o) => (
                <button
                  key={o.v}
                  onClick={() => setTarget(o.v)}
                  className={`py-2 rounded-lg text-sm font-semibold transition ${
                    target === o.v ? "bg-amber-700 text-white" : "bg-stone-800 text-stone-300 hover:bg-stone-700"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-red-400 text-sm">{error}</p>}

          <button
            onClick={() => create(true)}
            disabled={busy}
            className="w-full py-3.5 bg-amber-700 hover:bg-amber-600 disabled:opacity-60 text-white font-bold rounded-xl shadow-lg transition active:scale-95"
          >
            {busy ? "Dealing…" : `Play vs computer${players > 2 ? ` (${players - 1} bots)` : ""}`}
          </button>
          <button
            onClick={() => create(false)}
            disabled={busy}
            className="w-full py-3 bg-stone-800 hover:bg-stone-700 disabled:opacity-60 text-stone-100 font-semibold rounded-xl transition active:scale-95"
          >
            Invite friends &amp; family
          </button>
          <p className="text-[11px] text-stone-500 text-center">
            With friends, you can still fill empty seats with the computer.
          </p>
        </div>

        {isMockMode && (
          <p className="text-xs text-stone-500">
            Local mode — open the game link in another tab to test multiplayer on one machine.
          </p>
        )}

        <div className="flex justify-center gap-5 text-xs text-stone-500">
          <button onClick={() => setRules(true)} className="hover:text-stone-300 underline underline-offset-2">
            How to play
          </button>
          <Link href="/" className="hover:text-stone-300 underline underline-offset-2">
            ← Mahbusa backgammon
          </Link>
        </div>
      </div>
      {rules && <RulesSheet onClose={() => setRules(false)} />}
    </main>
  );
}
