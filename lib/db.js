import {initial} from './seed.js';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL;
const token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;
const key='qskill:internship:v1';
let sqlite;
async function open(){
 if(sqlite)return sqlite;
 const {DatabaseSync}=await import('node:sqlite');
 const path=process.env.DB_PATH||'data/qskill.sqlite';
 mkdirSync(dirname(path),{recursive:true});
 sqlite=new DatabaseSync(path);
 sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), document TEXT NOT NULL)');
 sqlite.prepare('INSERT OR IGNORE INTO state VALUES (1,?)').run(JSON.stringify(initial()));
 return sqlite;
}
async function redis(cmd){
 const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(8000)});
 const data=await response.json();
 if(!response.ok||data.error)throw Error('Database request failed');
 return data.result;
}
export const storageMode=()=>url&&token?'Redis':process.env.VERCEL?'unconfigured':'SQLite';
export async function transaction(fn,write=false){
 if(url&&token){
  for(let tries=0;tries<5;tries++){
   let raw=await redis(['GET',key]);
   if(raw===null){await redis(['SET',key,JSON.stringify(initial()),'NX']);raw=await redis(['GET',key]);}
   const state=JSON.parse(raw), result=fn(state);
   if(!write)return result;
   const ok=await redis(['EVAL',"if redis.call('GET',KEYS[1])==ARGV[1] then redis.call('SET',KEYS[1],ARGV[2]); return 1 else return 0 end",1,key,raw,JSON.stringify(state)]);
   if(ok===1)return result;
  }
  throw Object.assign(Error('Concurrent changes. Please retry.'),{status:409});
 }
 if(process.env.VERCEL)throw Object.assign(Error('Database is not configured. Contact the deployment owner.'),{status:503});
 const db=await open(); db.exec(write?'BEGIN IMMEDIATE':'BEGIN');
 try{const state=JSON.parse(db.prepare('SELECT document FROM state WHERE id=1').get().document);const result=fn(state);if(write)db.prepare('UPDATE state SET document=? WHERE id=1').run(JSON.stringify(state));db.exec('COMMIT');return result;}
 catch(e){db.exec('ROLLBACK');throw e;}
}
