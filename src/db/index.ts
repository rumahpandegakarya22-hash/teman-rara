import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diset (lihat .env.example)");

// Bawaan libsql: 20 kueri bersamaan, antreannya dipakai semua request. Di Workers, request
// yang menunggu giliran dari request lain bisa macet ("code had hung").
const client = createClient({
  url,
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  concurrency: 300,
});

export const db = drizzle(client, { schema });
export { schema };
