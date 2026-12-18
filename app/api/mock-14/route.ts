import { NextRequest, NextResponse } from "next/server";
import { FourteenRecord } from "@/lib/fourteen/types";

// Server-side in-memory store for local (no-Supabase) play of the card game 14.
declare global {
  // eslint-disable-next-line no-var
  var __fourteen_mock_store: Record<string, FourteenRecord> | undefined;
}
if (!global.__fourteen_mock_store) global.__fourteen_mock_store = {};
const store = global.__fourteen_mock_store;

export async function GET(req: NextRequest) {
  const roomCode = req.nextUrl.searchParams.get("roomCode");
  if (!roomCode) return NextResponse.json({ error: "roomCode required" }, { status: 400 });
  return NextResponse.json(store[roomCode] ?? null);
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as FourteenRecord;
  if (!body.room_code) return NextResponse.json({ error: "room_code required" }, { status: 400 });
  if (store[body.room_code]) return NextResponse.json({ error: "exists" }, { status: 409 });
  store[body.room_code] = { ...body, version: 1, updated_at: new Date().toISOString() };
  return NextResponse.json(store[body.room_code]);
}

// Optimistic concurrency: the write only lands if expectedVersion matches.
export async function PATCH(req: NextRequest) {
  const roomCode = req.nextUrl.searchParams.get("roomCode");
  if (!roomCode || !store[roomCode]) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { state, status, expectedVersion } = await req.json();
  const current = store[roomCode];
  if (current.version !== expectedVersion) return NextResponse.json(current, { status: 409 });
  store[roomCode] = {
    ...current,
    state,
    status: status ?? current.status,
    version: current.version + 1,
    updated_at: new Date().toISOString(),
  };
  return NextResponse.json(store[roomCode]);
}
