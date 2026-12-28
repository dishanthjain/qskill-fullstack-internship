import {transaction,storageMode} from './db.js';
import {id,fail,str,integer,choice,hashPassword,checkPassword,login,safeUser,userFor,requireUser,hashToken} from './security.js';
import {products,jobs,courses} from './seed.js';
const roles={shop:['customer'],jobs:['candidate','recruiter'],learn:['student','instructor']};
const find=(list,key)=>list.find(x=>x.id===key)||fail(404,'Record not found.');
const own=(item,user)=>{if(item.owner!==user.id)fail(403,'You cannot manage this record.');return item};
const publicCourse=c=>({...c,lessons:c.lessons.map(({id,title})=>({id,title}))});
const stamp=()=>new Date().toISOString();
const orderStatus=['Placed','Processing','Shipped','Delivered','Cancelled'];
const applicationStatus=['Submitted','Reviewing','Interview','Accepted','Rejected'];
const tokenFrom=req=>String(req.headers.authorization||'').replace(/^Bearer /,'');
const search=(items,q,category,field)=>items.filter(x=>(!q||Object.values(x).filter(v=>typeof v==='string').join(' ').toLowerCase().includes(q))&&(!category||x[field]===category));
function register(s,app,b){
 const name=str(b.name,'Name',80,2),email=str(b.email,'Email',180).toLowerCase(),password=str(b.password,'Password',128,8);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'Enter a valid email.');
 if(app==='shop'&&email==='admin@qskill.demo')fail(403,'Reserved admin account.');
 if(s.users.some(u=>u.app===app&&u.email===email))fail(409,'An account already exists.');
 const role=choice(b.role||roles[app][0],roles[app],'role');
 const user={id:id(),app,name,email,role,password:hashPassword(password),profile:{headline:'',skills:'',bio:''}};
 s.users.push(user);return {token:login(s,user),user:safeUser(user)};
}
function route(s,app,parts,method,b,query,token){
 const [resource,rid,sub]=parts,u=userFor(s,token,app),q=(query.get('q')||'').toLowerCase(),filter=query.get('category')||'';
 if(resource==='auth'){
  if(rid==='register'&&method==='POST')return register(s,app,b);
  if(rid==='login'&&method==='POST'){const email=str(b.email,'Email',180).toLowerCase();const pw=str(b.password,'Password',128);let account=s.users.find(x=>x.app===app&&x.email===email);
   if(app==='shop'&&email==='admin@qskill.demo'&&process.env.ADMIN_PASSWORD&&pw===process.env.ADMIN_PASSWORD&&!account){account={id:id(),app,name:'Store admin',email,role:'admin',password:hashPassword(pw),profile:{}};s.users.push(account);}
   if(!account||!checkPassword(pw,account.password))fail(401,'Invalid email or password.');
   return {token:login(s,account),user:safeUser(account)};
  }
  if(rid==='logout'&&method==='POST'){s.sessions=s.sessions.filter(x=>x.hash!==hashToken(token));return {ok:true}}
  if(rid==='me'&&method==='GET')return {user:safeUser(requireUser(u))};
  if(rid==='profile'&&method==='PATCH'){requireUser(u);u.name=str(b.name,'Name',80,2);u.profile={headline:str(b.headline||'', 'Headline',120,0),skills:str(b.skills||'','Skills',300,0),bio:str(b.bio||'','Bio',1000,0)};return safeUser(u)}
 }
 if(app==='shop'){
  if(resource==='products'){
   if(method==='GET')return rid?find(s.products,rid):search(s.products,q,filter,'category');
   requireUser(u,'admin');
   if(method==='DELETE'){find(s.products,rid);if(s.orders.some(o=>o.items.some(i=>i.productId===rid)))fail(409,'This product has order history.');s.products=s.products.filter(x=>x.id!==rid);Object.values(s.carts).forEach(cart=>delete cart[rid]);return {ok:true}}
   if(method==='POST'||method==='PATCH'){const item={id:rid||id(),name:str(b.name,'Product name'),category:choice(b.category,['Audio','Workspace','Lifestyle'],'category'),price:integer(b.price,'Price',1),stock:integer(b.stock,'Stock',0,100000),visual:choice(b.visual||'box',['headphones','lamp','backpack','keyboard','speaker','bottle','box'],'visual'),description:str(b.description,'Description',1200)};
    if(rid)Object.assign(find(s.products,rid),item);else s.products.push(item);return item;}
  }
  if(resource==='cart'){
   requireUser(u,'customer');const cart=s.carts[u.id]??(s.carts[u.id]={});
   if(method==='GET')return Object.entries(cart).flatMap(([pid,quantity])=>{const product=s.products.find(x=>x.id===pid);return product?[{product,quantity}]:[]});
   if(method==='PUT'){const p=find(s.products,rid),quantity=integer(b.quantity,'Quantity',0,999);if(quantity>p.stock)fail(400,'Not enough stock.');if(quantity===0)delete cart[rid];else cart[rid]=quantity;return {ok:true}}
   if(method==='DELETE'){delete cart[rid];return {ok:true}}
  }
  if(resource==='orders'){
   requireUser(u);
   if(method==='GET')return s.orders.filter(x=>u.role==='admin'||x.userId===u.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
   if(method==='POST'){requireUser(u,'customer');const address=str(b.address,'Delivery address',500,8),cart=s.carts[u.id]||{},entries=Object.entries(cart);if(!entries.length)fail(400,'Your cart is empty.');
    const items=entries.map(([pid,quantity])=>{const p=find(s.products,pid);if(p.stock<quantity)fail(409,p.name+' is out of stock.');return {productId:pid,name:p.name,price:p.price,quantity}});
    items.forEach(i=>find(s.products,i.productId).stock-=i.quantity);
    const order={id:id(),userId:u.id,customer:u.name,address,items,total:items.reduce((n,i)=>n+i.price*i.quantity,0),status:'Placed',createdAt:stamp()};s.orders.push(order);s.carts[u.id]={};return order;}
   if(method==='PATCH'){requireUser(u,'admin');const o=find(s.orders,rid),status=choice(b.status,orderStatus,'order status');if(['Cancelled','Delivered'].includes(o.status)&&status!==o.status)fail(409,'This order is final.');if(status==='Cancelled'&&o.status!=='Cancelled')o.items.forEach(i=>{const p=s.products.find(x=>x.id===i.productId);if(p)p.stock+=i.quantity});o.status=status;return o;}
  }
 }
 if(app==='jobs'){
  if(resource==='jobs'){
   if(method==='GET')return rid?find(s.jobs,rid):search(s.jobs.filter(j=>query.get('mine')!=='1'||j.owner===u?.id),q,filter,'type');
   requireUser(u,'recruiter');
   if(method==='DELETE'){own(find(s.jobs,rid),u);if(s.applications.some(a=>a.jobId===rid))fail(409,'This job has applications.');s.jobs=s.jobs.filter(j=>j.id!==rid);return {ok:true}}
   if(method==='POST'||method==='PATCH'){const j={id:rid||id(),owner:u.id,title:str(b.title,'Job title'),company:str(b.company,'Company'),location:str(b.location,'Location'),type:choice(b.type,['Internship','Full-time','Part-time','Contract'],'type'),salary:str(b.salary,'Salary',100),description:str(b.description,'Description',1800,10),skills:str(b.skills,'Skills',300)};
    if(rid)Object.assign(own(find(s.jobs,rid),u),j);else s.jobs.push(j);return j;}
  }
  if(resource==='applications'){
   requireUser(u);
   if(method==='GET')return s.applications.filter(a=>u.role==='candidate'?a.candidateId===u.id:s.jobs.some(j=>j.id===a.jobId&&j.owner===u.id)).map(a=>({...a,job:find(s.jobs,a.jobId),candidate:safeUser(find(s.users,a.candidateId))}));
   if(method==='POST'){requireUser(u,'candidate');const j=find(s.jobs,b.jobId);if(s.applications.some(a=>a.jobId===j.id&&a.candidateId===u.id))fail(409,'You already applied.');const a={id:id(),jobId:j.id,candidateId:u.id,coverLetter:str(b.coverLetter,'Cover letter',1800,10),status:'Submitted',createdAt:stamp()};s.applications.push(a);return a;}
   if(method==='PATCH'){requireUser(u,'recruiter');const a=find(s.applications,rid);own(find(s.jobs,a.jobId),u);a.status=choice(b.status,applicationStatus,'application status');return a;}
  }
 }
 if(app==='learn'){
  if(resource==='courses'){
   if(method==='GET'){if(!rid)return search(s.courses.filter(c=>query.get('mine')!=='1'||c.owner===u?.id),q,filter,'category').map(publicCourse);
    const c=find(s.courses,rid),allowed=u&&(c.owner===u.id||s.enrollments.some(e=>e.courseId===c.id&&e.userId===u.id));return allowed?c:publicCourse(c);}
   requireUser(u,'instructor');
   if(sub==='lessons'){const c=own(find(s.courses,rid),u);if(method==='POST'){const l={id:id(),title:str(b.title,'Lesson title'),content:str(b.content,'Lesson resource',10000,10)};c.lessons.push(l);return l}
    const l=find(c.lessons,b.lessonId);if(method==='PATCH'){l.title=str(b.title,'Lesson title');l.content=str(b.content,'Lesson resource',10000,10);return l}if(method==='DELETE'){c.lessons=c.lessons.filter(x=>x.id!==l.id);s.enrollments.filter(e=>e.courseId===c.id).forEach(e=>e.completed=e.completed.filter(x=>x!==l.id));return {ok:true}}}
   if(method==='DELETE'){own(find(s.courses,rid),u);if(s.enrollments.some(e=>e.courseId===rid))fail(409,'Cannot delete an enrolled course.');s.courses=s.courses.filter(c=>c.id!==rid);return {ok:true}}
   if(method==='POST'||method==='PATCH'){const c={id:rid||id(),owner:u.id,title:str(b.title,'Course title'),category:choice(b.category,['Development','Design','Business','Data'],'category'),level:choice(b.level,['Beginner','Intermediate','Advanced'],'level'),description:str(b.description,'Description',1800,10),instructor:u.name};
    if(rid)Object.assign(own(find(s.courses,rid),u),c);else s.courses.push({...c,lessons:[]});return c;}
  }
  if(resource==='enrollments'){
   requireUser(u,'student');
   if(method==='GET')return s.enrollments.filter(e=>e.userId===u.id).map(e=>({...e,course:publicCourse(find(s.courses,e.courseId))}));
   if(method==='POST'){const c=find(s.courses,b.courseId);if(s.enrollments.some(e=>e.userId===u.id&&e.courseId===c.id))fail(409,'Already enrolled.');const e={id:id(),userId:u.id,courseId:c.id,completed:[],createdAt:stamp()};s.enrollments.push(e);return e;}
   if(method==='PATCH'){const e=find(s.enrollments,rid);if(e.userId!==u.id)fail(403,'Not your enrollment.');const c=find(s.courses,e.courseId);find(c.lessons,b.lessonId);if(b.completed===true){if(!e.completed.includes(b.lessonId))e.completed.push(b.lessonId)}else if(b.completed===false)e.completed=e.completed.filter(x=>x!==b.lessonId);else fail(400,'Completed must be boolean.');return e;}
  }
 }
 fail(404,'Endpoint not found.');
}
async function body(req){if(['GET','HEAD'].includes(req.method))return {};if(req.body!==undefined){const b=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Invalid JSON body.');return b}let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>64000)fail(413,'Request too large.')}if(!raw)return {};try{const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Invalid JSON body.');return b}catch{fail(400,'Invalid JSON body.')}}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const send=(code,data)=>{res.statusCode=code;res.end(JSON.stringify(data))};
 try{
  const url=new URL(req.url,'http://localhost'),routePath=url.searchParams.get('__route'),parts=routePath?routePath.split('/').filter(Boolean):url.pathname.split('/').filter(Boolean).slice(1),app=parts.shift(),method=req.method;
  if(app==='health')return send(200,{ok:storageMode()!=='unconfigured',storage:storageMode()});
  if(!roles[app])return send(404,{error:'Unknown application.'});
  const b=await body(req),token=tokenFrom(req);
  // Public sample catalog remains available before cloud DB configuration.
  if(storageMode()==='unconfigured'&&method==='GET'&&['products','jobs','courses'].includes(parts[0])){const list=app==='shop'?products:app==='jobs'?jobs:courses.map(publicCourse);return send(200,parts[1]?find(list,parts[1]):search(list,(url.searchParams.get('q')||'').toLowerCase(),url.searchParams.get('category')||'',app==='jobs'?'type':'category'))}
  const data=await transaction(s=>route(s,app,parts,method,b,url.searchParams,token),!['GET','HEAD'].includes(method));
  send(method==='POST'?201:200,data);
 }catch(e){const status=e.status||500;if(status===500)console.error('API error:',e.message);send(status,{error:status===500?'Unexpected server error. Try again.':e.message});}
}
