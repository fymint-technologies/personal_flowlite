
const $=id=>document.getElementById(id), CFG="txn_supabase_config_v1";
let sb=null,user=null,items=[],editingId=null;

const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=n=>"₹"+Number(n||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});

function msg(text,kind=""){const el=$("message");el.textContent=text;el.className="status "+kind;el.classList.remove("hidden");}
function hideMsg(){$("message").classList.add("hidden");}
function cfg(){try{return JSON.parse(localStorage.getItem(CFG)||"{}")}catch{return {}}}
function showSetup(){const c=cfg();$("projectUrl").value=c.url||"";$("projectKey").value=c.key||"";$("setupModal").classList.remove("hidden")}

function connect(){
 const c=cfg();
 if(!c.url||!c.key||!window.supabase)return false;
 sb=window.supabase.createClient(c.url,c.key);
 return true;
}

function showAuth(){user=null;items=[];$("authPanel").classList.remove("hidden");$("appArea").classList.add("hidden");$("accountBtn").classList.add("hidden");}
function showApp(){$("authPanel").classList.add("hidden");$("appArea").classList.remove("hidden");$("accountBtn").classList.remove("hidden");loadRows();}

async function init(){
 $("date").value=today();
 const categories=await fetch("./categories.json").then(r=>r.json()).catch(()=>[]);
 $("categoryOptions").innerHTML=categories.map(c=>`<option value="${esc(c)}">`).join("");
 if(!connect()){showAuth();$("setupNotice").classList.remove("hidden");showSetup();return;}
 $("setupNotice").classList.add("hidden");
 const {data:{session}}=await sb.auth.getSession();
 if(session){user=session.user;showApp()}else showAuth();
 sb.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;if(user)showApp();else showAuth()});
}

$("openSetup").onclick=showSetup;
$("accountBtn").onclick=showSetup;
$("closeSetup").onclick=()=>$("setupModal").classList.add("hidden");

$("saveSetup").onclick=()=>{
 const url=$("projectUrl").value.trim().replace(/\/$/,""),key=$("projectKey").value.trim();
 if(!/^https:\/\/.+\.supabase\.co$/.test(url)||!key){msg("Enter a valid Supabase project URL and browser publishable/anon key.","error");return}
 localStorage.setItem(CFG,JSON.stringify({url,key}));
 location.reload();
};

$("clearSetup").onclick=()=>{localStorage.removeItem(CFG);location.reload()};

$("signIn").onclick=async()=>{
 hideMsg();
 if(!sb)return showSetup();
 const {error}=await sb.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
 if(error)msg(error.message,"error");
};

$("signUp").onclick=async()=>{
 hideMsg();
 if(!sb)return showSetup();
 const {data,error}=await sb.auth.signUp({email:$("email").value.trim(),password:$("password").value});
 if(error)msg(error.message,"error");
 else msg(data.session?"Account created.":"Check your email to confirm your account, then sign in.");
};

$("signOut").onclick=async()=>{await sb.auth.signOut();};

$("entryForm").onsubmit=async e=>{
 e.preventDefault();
 hideMsg();
 const wasEditing=!!editingId;
 const row={
  date:$("date").value,
  title:$("title").value.trim(),
  type:$("type").value,
  category:$("category").value.trim()||"No category",
  amount:Number($("amount").value),
  note:$("note").value.trim(),
  user_id:user.id
 };
 if(!row.date||!row.title||!Number.isFinite(row.amount)||row.amount<=0)return msg("Enter a date, title and amount greater than zero.","error");
 $("saveBtn").disabled=true;
 const result=editingId
  ?await sb.from("transactions").update(row).eq("id",editingId).select().single()
  :await sb.from("transactions").insert(row).select().single();
 $("saveBtn").disabled=false;
 if(result.error)return msg(result.error.message,"error");
 resetForm();
 msg(wasEditing?"Transaction updated.":"Transaction added.");
 await loadRows();
};

function resetForm(){
 editingId=null;
 $("entryForm").reset();
 $("date").value=today();
 $("category").value="No category";
 $("formTitle").textContent="Add transaction";
 $("saveBtn").textContent="Add transaction ↓";
}

async function loadRows(){
 if(!user)return;
 hideMsg();
 $("refresh").disabled=true;
 const {data,error}=await sb.from("transactions")
  .select("id,date,title,type,category,amount,note,created_at")
  .order("date",{ascending:false})
  .order("created_at",{ascending:false})
  .limit(5000);
 $("refresh").disabled=false;
 if(error)return msg(error.message,"error");
 items=data||[];
 render();
}

function render(){
 const q=$("search").value.toLowerCase(),type=$("typeFilter").value;
 const visible=items.filter(r=>(!type||r.type===type)&&[r.date,r.title,r.type,r.category,r.note].join(" ").toLowerCase().includes(q));
 $("rows").innerHTML=visible.map(r=>`<tr><td>${esc(r.date)}</td><td>${esc(r.title)}</td><td class="${r.type==="income"?"income":"expense"}">${esc(r.type)}</td><td>${esc(r.category)}</td><td class="amount">${money(r.amount)}</td><td class="note">${esc(r.note)}</td><td><div class="rowactions"><button class="soft" data-edit="${r.id}">Edit</button><button class="danger" data-delete="${r.id}">Delete</button></div></td></tr>`).join("");
 $("empty").classList.toggle("hidden",visible.length>0);
 $("count").textContent=`${items.length} entries`;
 const income=items.filter(x=>x.type==="income").reduce((a,x)=>a+Number(x.amount),0);
 const expense=items.filter(x=>x.type==="expense").reduce((a,x)=>a+Number(x.amount),0);
 $("incomeTotal").textContent=money(income);
 $("expenseTotal").textContent=money(expense);
 $("netTotal").textContent=money(income-expense);
}

$("rows").onclick=async e=>{
 const eb=e.target.closest("[data-edit]"),db=e.target.closest("[data-delete]");
 if(eb){
  const r=items.find(x=>x.id===eb.dataset.edit);
  if(!r)return;
  editingId=r.id;
  ["date","title","type","category","amount","note"].forEach(k=>$(k).value=r[k]??"");
  $("formTitle").textContent="Edit transaction";
  $("saveBtn").textContent="Save changes";
  window.scrollTo({top:0,behavior:"smooth"});
 }
 if(db&&confirm("Delete this transaction permanently?")){
  const {error}=await sb.from("transactions").delete().eq("id",db.dataset.delete);
  if(error)msg(error.message,"error");
  else{msg("Transaction deleted.");await loadRows()}
 }
};

$("search").oninput=render;
$("typeFilter").onchange=render;
$("refresh").onclick=loadRows;

function tsv(){
 return [["Date","Title","Type","Category","Amount","Note"],...items.map(r=>[r.date,r.title,r.type,r.category,r.amount,r.note])]
  .map(row=>row.map(v=>String(v??"").replace(/\t/g," ").replace(/\r?\n/g," ")).join("\t")).join("\n");
}

$("copyAll").onclick=async()=>{
 try{await navigator.clipboard.writeText(tsv());msg("All rows copied. Paste directly into your spreadsheet.")}
 catch{msg("Clipboard access unavailable. Use Export CSV.","error")}
};

$("exportCsv").onclick=()=>{
 const rows=[["Date","Title","Type","Category","Amount","Note"],...items.map(r=>[r.date,r.title,r.type,r.category,r.amount,r.note])];
 download("transactions.csv","\ufeff"+rows.map(row=>row.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")).join("\r\n"),"text/csv;charset=utf-8");
};

function download(name,data,type){
 const a=document.createElement("a"),u=URL.createObjectURL(new Blob([data],{type}));
 a.href=u;a.download=name;a.click();URL.revokeObjectURL(u);
}

$("importStarter").onclick=async()=>{
 if(!confirm("Import the 179 starter transactions from Planner.xlsx into this account? Existing rows will be kept. Import only once."))return;
 $("importStarter").disabled=true;
 try{
  const starter=await fetch("./starter-transactions.json").then(r=>r.json());
  let inserted=0;
  for(let i=0;i<starter.length;i+=50){
   const batch=starter.slice(i,i+50).map(r=>({...r,user_id:user.id}));
   const {error}=await sb.from("transactions").insert(batch);
   if(error)throw error;
   inserted+=batch.length;
  }
  msg(`${inserted} starter transactions imported.`);
  await loadRows();
 }catch(e){msg("Import stopped: "+(e.message||e),"error")}
 $("importStarter").disabled=false;
};

if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));

init();
