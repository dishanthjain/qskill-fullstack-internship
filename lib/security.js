import {randomBytes,scryptSync,timingSafeEqual,createHash,randomUUID} from 'node:crypto';
export const id=()=>randomUUID();
export const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
export function str(value,label,max=160,min=1){if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)fail(400,label+' must be '+min+'–'+max+' characters.');return value.trim()}
export function integer(value,label,min=0,max=1000000){if(!Number.isInteger(Number(value))||value===''||value===null||Number(value)<min||Number(value)>max)fail(400,label+' is invalid.');return Number(value)}
export function choice(value,options,label){if(!options.includes(value))fail(400,'Invalid '+label+'.');return value}
export function hashPassword(password){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex')}
export function checkPassword(password,hash){const [salt,hex]=hash.split(':');return timingSafeEqual(Buffer.from(hex,'hex'),scryptSync(password,salt,64))}
export const hashToken=t=>createHash('sha256').update(t).digest('hex');
export function login(state,user){const token=randomBytes(32).toString('hex');state.sessions=state.sessions.filter(s=>s.expires>Date.now());state.sessions.push({hash:hashToken(token),userId:user.id,expires:Date.now()+7*86400000});return token;}
export const safeUser=({id,name,email,role,app,profile})=>({id,name,email,role,app,profile});
export function userFor(state,token,app){const session=token&&state.sessions.find(s=>s.hash===hashToken(token)&&s.expires>Date.now());return session&&state.users.find(u=>u.id===session.userId&&u.app===app)||null;}
export function requireUser(user,role){if(!user)fail(401,'Please sign in first.');if(role&&user.role!==role)fail(403,'You do not have permission for this action.');return user;}
