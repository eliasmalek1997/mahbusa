"use client";
import { supabase, isMockMode } from "../supabase/client";
import { FourteenRecord, FourteenState } from "./types";

type SaveResult = { ok: true; record: FourteenRecord } | { ok: false; record: FourteenRecord | null };

export function statusFor(state: FourteenState): FourteenRecord["status"] {
  if (state.phase === "lobby") return "waiting";
  if (state.phase === "matchOver") return "complete";
  return "active";
}

export async function getFourteenRoom(roomCode: string): Promise<FourteenRecord | null> {
  if (isMockMode) {
    const res = await fetch(`/api/mock-14?roomCode=${roomCode}`, { cache: "no-store" });
    if (!res.ok) return null;
    return res.json();
  }
  const { data } = await supabase!.from("fourteen_games").select("*").eq("room_code", roomCode).maybeSingle();
  return (data as FourteenRecord) ?? null;
}

export async function createFourteenRoom(roomCode: string, state: FourteenState): Promise<FourteenRecord> {
  const now = new Date().toISOString();
  const record: FourteenRecord = {
    room_code: roomCode,
    status: statusFor(state),
    state,
    version: 1,
    created_at: now,
    updated_at: now,
  };
  if (isMockMode) {
    const res = await fetch("/api/mock-14", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record),
    });
    if (!res.ok) throw new Error("Could not create room");
    return res.json();
  }
  const { data, error } = await supabase!.from("fourteen_games").insert(record).select().single();
  if (error) throw new Error(error.message);
  return data as FourteenRecord;
}

/** Write a new state only if nobody else wrote since `expectedVersion`. */
export async function saveFourteenState(
  roomCode: string,
  state: FourteenState,
  expectedVersion: number
): Promise<SaveResult> {
  const status = statusFor(state);
  if (isMockMode) {
    const res = await fetch(`/api/mock-14?roomCode=${roomCode}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state, status, expectedVersion }),
    });
    if (res.status === 409) return { ok: false, record: await res.json() };
    if (!res.ok) return { ok: false, record: null };
    return { ok: true, record: await res.json() };
  }
  const { data, error } = await supabase!
    .from("fourteen_games")
    .update({ state, status, version: expectedVersion + 1, updated_at: new Date().toISOString() })
    .eq("room_code", roomCode)
    .eq("version", expectedVersion)
    .select();
  if (error) return { ok: false, record: null };
  if (!data || data.length === 0) return { ok: false, record: await getFourteenRoom(roomCode) };
  return { ok: true, record: data[0] as FourteenRecord };
}

export function subscribeFourteen(roomCode: string, onUpdate: (r: FourteenRecord) => void): () => void {
  if (isMockMode) return () => {};
  const channel = supabase!
    .channel(`fourteen:${roomCode}`)
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "fourteen_games", filter: `room_code=eq.${roomCode}` },
      (payload) => onUpdate(payload.new as FourteenRecord)
    )
    .subscribe();
  return () => supabase!.removeChannel(channel);
}
