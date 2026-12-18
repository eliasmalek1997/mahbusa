"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Action, FourteenRecord, FourteenState, Result } from "@/lib/fourteen/types";
import {
  applyAction,
  claimSeat,
  joinSeat,
  setSeatKind,
  startMatch,
} from "@/lib/fourteen/engine";
import { botStep } from "@/lib/fourteen/bot";
import {
  getFourteenRoom,
  saveFourteenState,
  subscribeFourteen,
} from "@/lib/fourteen/repository";
import { isMockMode } from "@/lib/supabase/client";
import GameTable from "@/components/fourteen/GameTable";
import Lobby from "@/components/fourteen/Lobby";
import RulesModal from "@/components/fourteen/RulesModal";

type Mutator = (s: FourteenState) => Result<FourteenState>;

export default function FourteenRoom() {
  const params = useParams();
  const roomCode = (params.roomCode as string).toUpperCase();

  const [rec, setRec] = useState<FourteenRecord | null>(null);
  const recRef = useRef<FourteenRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [clientId, setClientId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [rules, setRules] = useState(false);
  const [copied, setCopied] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const put = useCallback((r: FourteenRecord) => {
    recRef.current = r;
    setRec(r);
  }, []);

  // Who am I in this browser tab?
  useEffect(() => {
    const key = `fourteen_client_${roomCode}`;
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(key, id);
    }
    setClientId(id);
    setNameInput(localStorage.getItem("mahbusa_player_name") ?? "");
  }, [roomCode]);

  // Initial load, realtime subscription, and a polling fallback.
  useEffect(() => {
    let cancelled = false;
    const take = (r: FourteenRecord | null) => {
      if (cancelled || !r) return;
      if (!recRef.current || r.version > recRef.current.version) put(r);
    };
    getFourteenRoom(roomCode).then((r) => {
      if (cancelled) return;
      take(r);
      setLoading(false);
    });
    const unsub = subscribeFourteen(roomCode, take);
    const poll = setInterval(() => getFourteenRoom(roomCode).then(take), isMockMode ? 1500 : 4000);
    return () => {
      cancelled = true;
      unsub();
      clearInterval(poll);
    };
  }, [roomCode, put]);

  /**
   * Apply a change to the shared state. Changes are queued so they never
   * overlap, written with the version we last saw, and retried on fresh state
   * if someone else wrote first.
   */
  const mutate = useCallback(
    (fn: Mutator, opts: { optimistic?: boolean; retry?: boolean; quiet?: boolean } = {}) => {
      const { optimistic = false, retry = true, quiet = false } = opts;
      queue.current = queue.current.then(async () => {
        for (let attempt = 0; attempt < (retry ? 3 : 1); attempt++) {
          const cur = recRef.current;
          if (!cur) return;
          const res = fn(cur.state);
          if (!res.ok) {
            if (!quiet && res.error) setError(res.error);
            return;
          }
          if (optimistic) put({ ...cur, state: res.value, version: cur.version + 1 });
          const saved = await saveFourteenState(roomCode, res.value, cur.version);
          if (saved.ok) {
            put(saved.record);
            return;
          }
          if (saved.record) put(saved.record);
          else {
            if (!quiet) setError("Connection problem — please try again.");
            return;
          }
        }
      });
    },
    [roomCode, put]
  );

  const mySeat =
    rec && clientId ? rec.state.seats.findIndex((s) => s.clientId === clientId) : -1;
  const seat = mySeat >= 0 ? mySeat : null;
  const state = rec?.state ?? null;

  const act = useCallback(
    (a: Action) => {
      if (seat === null) return;
      mutate((s) => applyAction(s, seat, a), { optimistic: true });
    },
    [mutate, seat]
  );

  // Computer players are driven by the browsers of the seated humans. The first
  // human seat is the primary driver; the others only step in after a longer
  // delay in case the primary has left. The version check guarantees a move
  // lands only once even if two browsers do try.
  useEffect(() => {
    if (!state || seat === null) return;
    if (state.phase !== "draw" && state.phase !== "play") return;
    if (state.seats[state.current].kind !== "bot") return;
    const primary = state.seats.findIndex((s) => s.kind === "human");
    const backupDelay = seat === primary ? 0 : 3500;
    const timer = setTimeout(
      () =>
        mutate(
          (s) => {
            const inRound = s.phase === "draw" || s.phase === "play";
            if (!inRound || s.seats[s.current].kind !== "bot") return { ok: false, error: "" };
            return applyAction(s, s.current, botStep(s, s.current));
          },
          { retry: false, quiet: true }
        ),
      (state.phase === "draw" ? 900 : 650) + backupDelay
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec?.version, seat]);

  // Tab title: nudge when it's your turn.
  useEffect(() => {
    if (!state || seat === null) return;
    const mine = (state.phase === "draw" || state.phase === "play") && state.current === seat;
    document.title = mine ? "🃏 Your turn! — 14" : "14 — Lebanese card game";
    return () => {
      document.title = "14 — Lebanese card game";
    };
  }, [state?.current, state?.phase, seat]); // eslint-disable-line react-hooks/exhaustive-deps

  const shareUrl =
    typeof window !== "undefined" ? `${window.location.origin}/14/${roomCode}` : `/14/${roomCode}`;

  // ── Rendering ──────────────────────────────────────────────────────────────

  const shell = (children: React.ReactNode) => (
    <main className="min-h-screen bg-stone-950 flex flex-col">
      <header className="flex items-center justify-between px-4 py-3 text-sm">
        <Link href="/14" className="font-extrabold text-xl text-stone-100 tracking-tight">
          🃏 14
        </Link>
        <div className="flex items-center gap-3 text-xs text-stone-400">
          {state && state.phase !== "lobby" && state.seats.some((s) => s.kind === "open" || s.kind === "human") && (
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                } catch {}
              }}
              className="hover:text-stone-200"
            >
              {copied ? "Link copied" : `Room ${roomCode} · copy link`}
            </button>
          )}
          <button onClick={() => setRules(true)} className="hover:text-stone-200 underline underline-offset-2">
            Rules
          </button>
        </div>
      </header>
      <div className="flex-1 flex flex-col justify-center py-2">{children}</div>
      {rules && <RulesModal onClose={() => setRules(false)} />}
    </main>
  );

  if (loading || !clientId) return shell(<p className="text-center text-stone-500">Loading…</p>);

  if (!rec || !state)
    return shell(
      <div className="text-center space-y-3">
        <p className="text-stone-300">Game not found.</p>
        <Link href="/14" className="text-amber-500 underline">
          Start a new game
        </Link>
      </div>
    );

  // Not seated yet: join an open seat, or watch.
  if (seat === null) {
    const hasOpen = state.phase === "lobby" && state.seats.some((s) => s.kind === "open");
    if (hasOpen) {
      return shell(
        <div className="w-full max-w-sm mx-auto px-4 space-y-4 text-center">
          <h2 className="text-2xl font-bold">Join the game</h2>
          <p className="text-stone-400 text-sm">
            {state.seats[0].name} invited you to play 14.
          </p>
          <input
            className="w-full bg-stone-800 border border-white/10 rounded-xl px-4 py-3 text-stone-100 placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
            placeholder="Your name"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            maxLength={30}
          />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            onClick={() => {
              const name = nameInput.trim() || "Guest";
              localStorage.setItem("mahbusa_player_name", name);
              mutate((s) => {
                const r = joinSeat(s, name, clientId);
                return r.ok ? { ok: true, value: r.value.state } : r;
              });
            }}
            className="w-full py-3.5 bg-amber-700 hover:bg-amber-600 text-white font-bold rounded-xl active:scale-95 transition"
          >
            Join
          </button>
        </div>
      );
    }
    const humans = state.seats.map((s, i) => ({ s, i })).filter((x) => x.s.kind === "human");
    return shell(
      <div className="space-y-4">
        {state.phase !== "lobby" && (
          <div className="max-w-sm mx-auto px-4 space-y-2 text-center">
            <p className="text-stone-400 text-sm">This game is in progress. Are you one of the players?</p>
            <div className="flex flex-wrap gap-2 justify-center">
              {humans.map(({ s, i }) => (
                <button
                  key={i}
                  onClick={() => mutate((st) => claimSeat(st, i, clientId))}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-sm text-stone-200"
                >
                  I'm {s.name}
                </button>
              ))}
            </div>
            <p className="text-xs text-stone-600">…or just watch below.</p>
          </div>
        )}
        {state.phase === "lobby" ? (
          <p className="text-center text-stone-400">This game is full.</p>
        ) : (
          <GameTable state={state} mySeat={null} onAction={() => {}} error={null} onClearError={() => {}} />
        )}
      </div>
    );
  }

  if (state.phase === "lobby") {
    return shell(
      <Lobby
        state={state}
        mySeat={seat}
        shareUrl={shareUrl}
        roomCode={roomCode}
        onSetSeat={(i, kind) => mutate((s) => setSeatKind(s, i, kind))}
        onStart={() => mutate((s) => startMatch(s))}
      />
    );
  }

  return shell(
    <GameTable
      state={state}
      mySeat={seat}
      onAction={act}
      error={error}
      onClearError={() => setError(null)}
      storageKey={`${roomCode}_${seat}`}
    />
  );
}
