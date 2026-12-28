import {initial} from './seed.js';
import {mkdirSync} from 'node:fs';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL;
const token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;
const blobConfigured=Boolean(process.env.BLOB_READ_WRITE_TOKEN||process.env.BLOB_STORE_ID);
const key='qskill:internship:v1',blobPath='qskill-internship.sqlite';
let sqlite;
async function database(path){
 const {DatabaseSync}=await import('node:sqlite');
 mkdirSync(dirname(path),{recursive:true});
 const db=new DatabaseSync(path);
 db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), document TEXT NOT NULL)');
 db.prepare('INSERT OR IGNORE INTO state VALUES (1,?)').run(JSON.stringify(initial()));
 return db;
}
async function open(){
 if(sqlite)return sqlite;
 sqlite=await database(process.env.DB_PATH||'data/qskill.sqlite');
 sqlite.exec('PRAGMA journal_mode=WAL');
 return sqlite;
}
function apply(db,fn,write){
 db.exec(write?'BEGIN IMMEDIATE':'BEGIN');
 try{const state=JSON.parse(db.prepare('SELECT document FROM state WHERE id=1').get().document);const result=fn(state);if(write)db.prepare('UPDATE state SET document=? WHERE id=1').run(JSON.stringify(state));db.exec('COMMIT');return result;}
 catch(e){db.exec('ROLLBACK');throw e;}
}
async function redis(cmd){
 const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(8000)});
 const data=await response.json();
 if(!response.ok||data.error)throw Error('Database request failed');
 return data.result;
}
async function blobTransaction(fn,write){
 const {get,put,head,BlobNotFoundError,BlobPreconditionFailedError}=await import('@vercel/blob');
 for(let tries=0;tries<5;tries++){
  const folder=await mkdtemp(join(tmpdir(),'qskill-db-')),file=join(folder,'state.sqlite');
  let db,existing,metadata;
  try{
   if(write){try{metadata=await head(blobPath)}catch(error){if(!(error instanceof BlobNotFoundError))throw error}}
   existing=await get(blobPath,{access:'private',useCache:false});
   if(write&&Boolean(metadata)!==Boolean(existing))continue;
   if(existing?.statusCode===200){const bytes=Buffer.from(await new Response(existing.stream).arrayBuffer());await writeFile(file,bytes);}
   else if(existing)throw Error('Unexpected blob status');
   db=await database(file);
   const result=apply(db,fn,write);db.close();db=null;
   if(!write)return result;
   try{
    await put(blobPath,await readFile(file),{access:'private',addRandomSuffix:false,allowOverwrite:Boolean(existing),...(existing?{ifMatch:metadata.etag}:{}),contentType:'application/octet-stream'});
    return result;
   }catch(error){
    if(error instanceof BlobPreconditionFailedError||(!existing&&/already exists|overwrite/i.test(error.message)))continue;
    throw error;
   }
  }finally{db?.close();await rm(folder,{recursive:true,force:true});}
 }
 throw Object.assign(Error('Concurrent changes. Please retry.'),{status:409});
}
export const storageMode=()=>url&&token?'Redis':blobConfigured?'SQLite / private Blob':process.env.VERCEL?'unconfigured':'SQLite';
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
 if(blobConfigured)return blobTransaction(fn,write);
 if(process.env.VERCEL)throw Object.assign(Error('Database is not configured. Contact the deployment owner.'),{status:503});
 return apply(await open(),fn,write);
}
