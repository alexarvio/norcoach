import "server-only";
import { createHash, createPublicKey, createVerify, randomBytes, type JsonWebKey } from "node:crypto";
import { STAFF_DOMAIN, staffGoogleClient } from "./staffSession";

// Sign in with Google for the staff admin (3 Dec, Alex; app/lib/staffSession.ts): Google's own OAuth with PKCE, `hd`
// asking for the norcoachapp.com Workspace. The hint only picks the accounts Google offers; whether someone is one of
// the Workspace's own is what the ID token says, checked here: Google's signature, our client as its audience, Google as
// its issuer, not run out, our nonce, `hd` the domain, the email verified and on the domain. Nothing else is trusted.

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

const rnd = (n = 32) => randomBytes(n).toString("base64url");

/** What the round trip keeps in its short cookie: the state, the nonce, the PKCE verifier and where to land. */
export type StaffOAuthTrip = { state: string; nonce: string; verifier: string; next: string | null; at: number };

export function newStaffTrip(next: string | null): StaffOAuthTrip {
  return { state: rnd(), nonce: rnd(), verifier: rnd(48), next, at: Date.now() };
}

/** Google's sign-in page for this trip. */
export function staffAuthorizeUrl(trip: StaffOAuthTrip, redirectUri: string): string | null {
  const client = staffGoogleClient();
  if (!client) return null;
  const challenge = createHash("sha256").update(trip.verifier).digest("base64url");
  const q = new URLSearchParams({
    client_id: client.id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    hd: STAFF_DOMAIN,
    state: trip.state,
    nonce: trip.nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${AUTH_URL}?${q}`;
}

type Jwk = JsonWebKey & { kid?: string };
let certs: { at: number; keys: Jwk[] } | null = null;

async function googleKeys(force = false): Promise<Jwk[]> {
  if (!force && certs && Date.now() - certs.at < 60 * 60 * 1000) return certs.keys;
  const r = await fetch(CERTS_URL, { cache: "no-store" });
  if (!r.ok) throw new Error(`Google certs ${r.status}`);
  const keys = ((await r.json()) as { keys?: Jwk[] }).keys ?? [];
  certs = { at: Date.now(), keys };
  return keys;
}

const part = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as Record<string, unknown>;

/** Google's signature on an ID token (RS256 with one of its published keys), else throws. */
async function verifySignature(token: string): Promise<Record<string, unknown>> {
  const [h, p, sig] = token.split(".");
  if (!h || !p || !sig) throw new Error("Not a token");
  const head = part(h);
  if (head.alg !== "RS256" || typeof head.kid !== "string") throw new Error("Not RS256");
  let jwk = (await googleKeys()).find((k) => k.kid === head.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === head.kid);
  if (!jwk) throw new Error("Unknown key");
  const ok = createVerify("RSA-SHA256").update(`${h}.${p}`).verify(createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(sig, "base64url"));
  if (!ok) throw new Error("Bad signature");
  return part(p);
}

export type StaffGoogleWho = { email: string; name: string | null; hd: string | null };

/**
 * Trades the code Google sent back for its ID token and checks every claim. Returns who it is (`hd` null for an account
 * outside the Workspace, so the sign-in can say Not on Norcoach staff with their email), or throws on anything else.
 */
export async function staffGoogleWho(code: string, trip: StaffOAuthTrip, redirectUri: string): Promise<StaffGoogleWho> {
  const client = staffGoogleClient();
  if (!client) throw new Error("No Google client");
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: client.id, client_secret: client.secret, redirect_uri: redirectUri, grant_type: "authorization_code", code_verifier: trip.verifier }),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`Google token ${r.status}`);
  const idToken = ((await r.json()) as { id_token?: string }).id_token;
  if (!idToken) throw new Error("No ID token");
  const c = await verifySignature(idToken);
  const now = Math.floor(Date.now() / 1000);
  if (!ISSUERS.includes(String(c.iss))) throw new Error("Wrong issuer");
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(client.id)) throw new Error("Wrong audience");
  if (typeof c.exp !== "number" || c.exp < now - 60) throw new Error("Run out");
  if (typeof c.iat === "number" && c.iat > now + 300) throw new Error("From the future");
  if (c.nonce !== trip.nonce) throw new Error("Wrong nonce");
  const email = typeof c.email === "string" ? c.email.trim().toLowerCase() : "";
  if (!email || c.email_verified !== true) throw new Error("Email not verified");
  const hd = typeof c.hd === "string" ? c.hd.toLowerCase() : null;
  const name = typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 120) : null;
  return { email, name, hd: hd === STAFF_DOMAIN && email.endsWith(`@${STAFF_DOMAIN}`) ? hd : null };
}
