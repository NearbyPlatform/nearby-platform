import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {closeSync,openSync,lstatSync} from 'node:fs';
import {createCommercialSandbox,recordCommercialReview,prepareSandboxPayouts,reconcileSandboxEvent,sandboxCommands} from './commercial-sandbox.js';

const ensure=(condition,message)=>{if(!condition)throw Error(message);};
const compareTerms=s=>JSON.stringify([s.amountMinor,s.currency,s.payouts.map(p=>[p.beneficiaryId,p.amountMinor,p.reference]).sort((a,b)=>a[0].localeCompare(b[0]))]);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;

// Dedicated local/synthetic sandbox only. Never put this file on an ephemeral
// hosted filesystem, expose it to clients, or connect it to a real provider.
export function openCommercialJournal(filename,{clock=Date.now}={}){
  ensure(typeof filename==='string'&&filename.length>0&&filename!==':memory:','A durable sandbox database file is required');
  // Create the private synthetic journal without world/group access. The
  // operator must also place it in a private directory. Reject symlinks.
  try{closeSync(openSync(filename,'wx',0o600));}catch(error){if(error.code!=='EEXIST')throw error;}
  const file=lstatSync(filename);ensure(file.isFile()&&(file.mode&0o077)===0,'Sandbox database must be a private regular file');
  const db=new DatabaseSync(filename,{timeout:5000});
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    PRAGMA trusted_schema=OFF;
    CREATE TABLE IF NOT EXISTS aggregate(
      booking_id TEXT PRIMARY KEY, version INTEGER NOT NULL CHECK(version>=0),
      state_json TEXT NOT NULL CHECK(json_valid(state_json)),
      CHECK(json_extract(state_json,'$.mode')='sandbox'),
      CHECK(json_extract(state_json,'$.bookingId')=booking_id),
      CHECK(json_extract(state_json,'$.version')=version)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS provider_events(
      event_id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES aggregate(booking_id),
      fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS outbox(
      reference TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES aggregate(booking_id),
      command_json TEXT NOT NULL CHECK(json_valid(command_json)),
      stage TEXT NOT NULL CHECK(stage IN ('queued','blocked','leased','reconcile','terminal')),
      attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
      next_ms INTEGER NOT NULL DEFAULT 0, lease_token TEXT, lease_until_ms INTEGER,
      CHECK(json_extract(command_json,'$.mode')='sandbox'),
      CHECK(json_extract(command_json,'$.reference')=reference),
      CHECK(json_extract(command_json,'$.idempotencyKey')=reference),
      CHECK((stage='leased')=(lease_token IS NOT NULL AND lease_until_ms IS NOT NULL))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS outbox_claim ON outbox(stage,next_ms,reference);
  `);
  const time=()=>{const now=clock();ensure(integer(now,0,Number.MAX_SAFE_INTEGER-900000),'Invalid journal clock');return now;};
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  const get=bookingId=>{const row=db.prepare('SELECT state_json FROM aggregate WHERE booking_id=?').get(bookingId);return row?JSON.parse(row.state_json):null;};
  const requireState=bookingId=>{const state=get(bookingId);ensure(state,'Sandbox booking not found');return state;};
  function syncOutbox(state){
    const commands=sandboxCommands(state),eligible=new Set(commands.map(c=>c.reference));
    for(const cmd of commands){
      const previous=db.prepare('SELECT command_json FROM outbox WHERE reference=?').get(cmd.reference);
      const payload=JSON.stringify(cmd);
      ensure(!previous||previous.command_json===payload,'Outbox immutable command conflict');
      db.prepare("INSERT INTO outbox(reference,booking_id,command_json,stage) VALUES(?,?,?,'queued') ON CONFLICT(reference) DO NOTHING").run(cmd.reference,state.bookingId,payload);
      db.prepare("UPDATE outbox SET stage='queued' WHERE reference=? AND stage='blocked'").run(cmd.reference);
    }
    for(const entry of [state.collection,...state.payouts]){
      if(['confirmed','failed'].includes(entry.status)){
        db.prepare("UPDATE outbox SET stage='terminal',lease_token=NULL,lease_until_ms=NULL WHERE reference=?").run(entry.reference);
      }else if(!eligible.has(entry.reference)){
        // Do not discard a lease or a reconciliation obligation when a dispute
        // holds payouts. Only block a command that has never been claimed.
        db.prepare("UPDATE outbox SET stage='blocked' WHERE reference=? AND stage='queued'").run(entry.reference);
      }
    }
  }
  function persist(before,after){
    if(before.version===after.version)return before;
    ensure(after.version===before.version+1&&before.bookingId===after.bookingId&&compareTerms(before)===compareTerms(after),'Invalid aggregate transition');
    const updated=db.prepare('UPDATE aggregate SET version=?,state_json=? WHERE booking_id=? AND version=?').run(after.version,JSON.stringify(after),after.bookingId,before.version);
    ensure(updated.changes===1,'Concurrent commercial transition');
    for(const e of after.events.slice(before.events.length)){
      const existing=db.prepare('SELECT booking_id,fingerprint FROM provider_events WHERE event_id=?').get(e.eventId);
      ensure(!existing||existing.booking_id===after.bookingId&&existing.fingerprint===e.fingerprint,'Global provider event ID conflict');
      db.prepare('INSERT INTO provider_events(event_id,booking_id,fingerprint) VALUES(?,?,?) ON CONFLICT(event_id) DO NOTHING').run(e.eventId,after.bookingId,e.fingerprint);
    }
    syncOutbox(after);return after;
  }
  const update=(id,fn)=>transaction(()=>{const current=requireState(id);return persist(current,fn(current));});
  return {
    create(terms){const initial=createCommercialSandbox(terms);return transaction(()=>{
      const existing=get(initial.bookingId);
      if(existing){ensure(compareTerms(existing)===compareTerms(initial),'Conflicting sandbox booking terms');return existing;}
      db.prepare('INSERT INTO aggregate(booking_id,version,state_json) VALUES(?,?,?)').run(initial.bookingId,initial.version,JSON.stringify(initial));syncOutbox(initial);return initial;
    });},
    get,
    review:(id,review)=>update(id,s=>recordCommercialReview(s,review)),
    preparePayouts:id=>update(id,prepareSandboxPayouts),
    async reconcile(id,raw,verify){
      ensure(typeof verify==='function','Trusted verifier required');
      // Verify external evidence exactly once outside the DB write lock. On
      // contention recompute against the newer aggregate, never overwrite it.
      const verified=await verify(raw);
      for(let retry=0;retry<8;retry++){
        const before=requireState(id),after=await reconcileSandboxEvent(before,verified,async event=>event);
        const written=transaction(()=>{
          const current=requireState(id);if(current.version!==before.version)return null;
          return persist(before,after);
        });
        if(written)return written;
      }
      throw Error('Concurrent event contention; retry verified reconciliation');
    },
    claim({leaseMs=30000}={}){
      ensure(integer(leaseMs,1000,300000),'Invalid lease duration');
      return transaction(()=>{
        const now=time();
        // A crash may occur after the provider accepted a request but before
        // we recorded it. Expired claims can only reconcile, never re-submit.
        db.prepare("UPDATE outbox SET stage='reconcile',lease_token=NULL,lease_until_ms=NULL,next_ms=? WHERE stage='leased' AND lease_until_ms<=?").run(now,now);
        const row=db.prepare("SELECT * FROM outbox WHERE stage IN ('queued','reconcile') AND next_ms<=? ORDER BY CASE stage WHEN 'reconcile' THEN 0 ELSE 1 END,next_ms,reference LIMIT 1").get(now);
        if(!row)return null;
        const action=row.stage==='queued'?'submit':'reconcile';
        const cmd=JSON.parse(row.command_json),token=randomUUID();
        if(action==='submit'){
          ensure(sandboxCommands(requireState(row.booking_id)).some(c=>c.reference===row.reference),'Command is no longer eligible');
        }
        const result=db.prepare("UPDATE outbox SET stage='leased',attempts=attempts+1,lease_token=?,lease_until_ms=? WHERE reference=? AND stage=?").run(token,now+leaseMs,row.reference,row.stage);
        ensure(result.changes===1,'Outbox claim contention');
        return {bookingId:row.booking_id,command:cmd,action,leaseToken:token,attempt:row.attempts+1,expiresAt:now+leaseMs};
      });
    },
    // The worker records an ambiguous/pending outcome as a reconciliation
    // obligation. The same command/reference survives retries and restarts.
    defer(claim,{delayMs=5000}={}){
      ensure(integer(delayMs,1000,600000),'Invalid backoff');
      return transaction(()=>{
        const now=time();
        const row=db.prepare("UPDATE outbox SET stage='reconcile',next_ms=?,lease_token=NULL,lease_until_ms=NULL WHERE reference=? AND stage='leased' AND lease_token=? AND lease_until_ms>?").run(now+delayMs,claim?.command?.reference??'',claim?.leaseToken??'',now);
        ensure(row.changes===1,'Stale or expired worker lease');return true;
      });
    },
    outbox(id){return db.prepare('SELECT reference,stage,attempts,next_ms AS nextAt FROM outbox WHERE booking_id=? ORDER BY reference').all(id).map(r=>({...r}));},
    close(){db.close();}
  };
}
