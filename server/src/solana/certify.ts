/**
 * Inspection certificates on Solana (MLH "Best use of Solana").
 *
 * The inspection JSON stored in Tiger Data is hashed (SHA-256 over a canonical form) and
 * the hash is published on-chain with the SPL Memo program:
 *     rodi:v1:<session>:<sha256>
 * The transaction signature is the certificate. Verifying = recompute the hash of the
 * current report, read the memo back from the chain, compare.
 *
 * Devnet by default (SOLANA_CLUSTER). The signing key is a local devnet keypair
 * (SOLANA_KEYPAIR_PATH, default server/.solana/devnet-keypair.json, gitignored), created
 * on first use and funded with the devnet faucet. Devnet SOL has no value.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
  clusterApiUrl,
  sendAndConfirmTransaction,
  type Cluster,
} from '@solana/web3.js';

export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
export const CLUSTER = (process.env.SOLANA_CLUSTER || 'devnet') as Cluster;
const RPC_URL = process.env.SOLANA_RPC_URL || clusterApiUrl(CLUSTER);
const KEYPAIR_PATH =
  process.env.SOLANA_KEYPAIR_PATH || path.resolve(process.cwd(), '.solana', `${CLUSTER}-keypair.json`);

let connection: Connection | null = null;
export function getConnection(): Connection {
  connection ??= new Connection(RPC_URL, 'confirmed');
  return connection;
}

export function explorerUrl(signature: string): string {
  const q = CLUSTER === 'mainnet-beta' ? '' : `?cluster=${CLUSTER}`;
  return `https://explorer.solana.com/tx/${signature}${q}`;
}

/** JSON with sorted keys: the same report always gives the same bytes. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** SHA-256 of the report content ("updated" is when it was saved, not what it says). */
export function reportHash(report: Record<string, unknown>): string {
  const { updated: _updated, ...content } = report;
  return createHash('sha256').update(canonicalJson(content)).digest('hex');
}

export function memoFor(session: string, sha256: string): string {
  return `rodi:v1:${session}:${sha256}`;
}

function loadOrCreateKeypair(): Keypair {
  if (fs.existsSync(KEYPAIR_PATH)) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEYPAIR_PATH, 'utf8'))));
  }
  if (CLUSTER === 'mainnet-beta') throw new Error('No keypair for mainnet: set SOLANA_KEYPAIR_PATH');
  const kp = Keypair.generate();
  fs.mkdirSync(path.dirname(KEYPAIR_PATH), { recursive: true, mode: 0o700 });
  fs.writeFileSync(KEYPAIR_PATH, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

export class NoFundsError extends Error {
  constructor(public address: string) {
    super(`La wallet de ${CLUSTER} ${address} no tiene SOL de prueba. Pide SOL en https://faucet.solana.com (red ${CLUSTER}) para esa dirección.`);
  }
}

let signer: Keypair | null = null;
export function getSigner(): Keypair {
  signer ??= loadOrCreateKeypair();
  return signer;
}

/** Devnet/testnet: top the signer up from the faucet when it cannot pay a few fees. */
async function ensureFunds(conn: Connection, kp: Keypair): Promise<void> {
  const balance = await conn.getBalance(kp.publicKey);
  if (balance >= 0.002 * LAMPORTS_PER_SOL || CLUSTER === 'mainnet-beta') return;
  try {
    const sig = await conn.requestAirdrop(kp.publicKey, 0.5 * LAMPORTS_PER_SOL);
    const latest = await conn.getLatestBlockhash();
    await conn.confirmTransaction({ signature: sig, ...latest }, 'confirmed');
  } catch {
    // the public RPC faucets are closed (410): the wallet has to be funded by hand
    throw new NoFundsError(kp.publicKey.toBase58());
  }
}

export async function publishMemo(memo: string): Promise<{ signature: string; signer: string }> {
  const conn = getConnection();
  const kp = getSigner();
  await ensureFunds(conn, kp);
  const ix = new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, 'utf8'),
  });
  const signature = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [kp], {
    commitment: 'confirmed',
  });
  return { signature, signer: kp.publicKey.toBase58() };
}

/** The memo text of a confirmed transaction, read back from the chain (null if absent). */
export async function readMemo(signature: string): Promise<string | null> {
  const tx = await getConnection().getTransaction(signature, {
    commitment: 'confirmed',
    maxSupportedTransactionVersion: 0,
  });
  if (!tx) return null;
  const msg = tx.transaction.message;
  const keys = msg.staticAccountKeys;
  for (const ix of msg.compiledInstructions) {
    if (keys[ix.programIdIndex]?.equals(MEMO_PROGRAM_ID)) return Buffer.from(ix.data).toString('utf8');
  }
  return null;
}
