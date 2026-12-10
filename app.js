const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const DB_NAME = "rca-secure-workspace";
let db, key, state = {patients:[],tasks:[],visits:[],ventilator:[],abg:[],scans:[]};
let currentPatientId = null, pendingImage = null, pendingImageData = null, modalHandler = null;

function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>req.result.createObjectStore("vault");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function getVault(){return new Promise((resolve,reject)=>{const tx=db.transaction("vault","readonly"),r=tx.objectStore("vault").get("main");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function putVault(value){return new Promise((resolve,reject)=>{const tx=db.transaction("vault","readwrite");tx.objectStore("vault").put(value,"main");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
const enc = new TextEncoder(), dec = new TextDecoder();
function b64(buf){return btoa(String.fromCharCode(...new Uint8Array(buf)))}
function unb64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
async function derive(pass,salt){const material=await crypto.subtle.importKey("raw",enc.encode(pass),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:250000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])}
async function encryptState(){const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc.encode(JSON.stringify(state)));await putVault({version:1,iv:b64(iv),cipher:b64(cipher)})}
async function decryptState(record){const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(record.iv)},key,unb64(record.cipher));state=JSON.parse(dec.decode(plain))}
function uid(){return crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)}
function today(){return new Date().toISOString().slice(0,10)}
function dateTime(){return new Date().toLocaleString()}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function initials(name){return (name||"").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"PT"}
async function persist(){await encryptState();renderAll()}
function showApp(){ $("#lockScreen").classList.add("hidden");$("#app").classList.remove("hidden");renderAll();updateConnection()}
function updateConnection(){const online=navigator.onLine;$("#connectionStatus").innerHTML=`<i></i>${online?"Online · Offline ready":"Offline ready"}`}
window.addEventListener("online",updateConnection);window.addEventListener("offline",updateConnection);

async function init(){
  db=await openDB();const saved=await getVault();
  $("#unlockForm").addEventListener("submit",async e=>{e.preventDefault();const pass=$("#passphrase").value;if(pass.length<8){toast("Use at least 8 characters.");return}
    const btn=$("#unlockBtn");btn.disabled=true;btn.textContent="Unlocking…";
    try{if(!saved){const salt=crypto.getRandomValues(new Uint8Array(16));key=await derive(pass,salt);await putVault({version:1,salt:b64(salt),iv:"",cipher:"",initialized:true});state={patients:[],tasks:[],visits:[],ventilator:[],abg:[],scans:[]};await encryptState();}else{key=await derive(pass,unb64(saved.salt));await decryptState(saved)}
      showApp();
    }catch(err){key=null;toast("Incorrect passphrase or backup data is damaged.");}
    btn.disabled=false;btn.textContent="Unlock workspace";
  });
  if(saved){$("#lockHint").textContent="Enter your passphrase to unlock your encrypted local workspace."}
  else{$("#lockHint").textContent="First time here? Create a passphrase (at least 8 characters) to initialize your encrypted local workspace."}
  bindEvents();
}
function bindEvents(){
  $$("[data-nav]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.nav)));
  $$("[data-action]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.action==="add-patient")openPatientModal();if(b.dataset.action==="add-task")openTaskModal()}));
  $("#patientSearch").addEventListener("input",renderPatientList);
  $("#cameraInput").addEventListener("change",handleImage);$("#photoInput").addEventListener("change",handleImage);
  $("#saveScanBtn").addEventListener("click",saveScan);
  $("#backupBtn").addEventListener("click",exportBackup);$("#exportBtn").addEventListener("click",exportBackup);
  $("#restoreInput").addEventListener("change",restoreBackup);$("#lockBtn").addEventListener("click",()=>{key=null;$("#app").classList.add("hidden");$("#lockScreen").classList.remove("hidden");$("#passphrase").value="";});
  $("#modalSave").addEventListener("click",e=>{if(modalHandler){e.preventDefault();modalHandler()}});
  $("#modal").addEventListener("close",()=>modalHandler=null);
}
function navigate(name){$$(".view").forEach(v=>v.classList.remove("active"));const target=$("#"+name+"View");if(target)target.classList.add("active");$$(".nav-item").forEach(b=>b.classList.toggle("selected",b.dataset.nav===name));if(name==="patients")renderPatientList();if(name==="tasks")renderTasks();if(name==="reports")renderRecords();if(name==="scan")populateScanPatients();window.scrollTo(0,0)}
function renderAll(){renderDashboard();renderPatientList();renderTasks();renderRecords();populateScanPatients()}
function renderDashboard(){
  $("#statPatients").textContent=state.patients.length;
  $("#statVisits").textContent=state.visits.filter(v=>v.date===today()).length;
  const todays=state.tasks.filter(t=>t.date===today());$("#statTasks").textContent=`${todays.filter(t=>t.done).length}/${todays.length}`;
  const list=state.patients.slice().sort((a,b)=>(b.updated||"").localeCompare(a.updated||"")).slice(0,4);
  $("#recentPatients").className=list.length?"patient-list":"patient-list empty-state";
  $("#recentPatients").innerHTML=list.length?list.map(patientCard).join(""):"No patients yet. Add your first patient to get started.";
  bindPatientCards("#recentPatients");
}
function patientCard(p){return `<button class="patient-card" data-patient="${p.id}" style="text-align:left;width:100%"><span class="avatar">${esc(initials(p.name))}</span><span class="patient-info"><b>${esc(p.name)}</b><small>${esc([p.room&&"Room "+p.room,p.mrn&&"ID "+p.mrn,p.diagnosis].filter(Boolean).join(" · ")||"Patient record")}</small></span><span class="arrow">›</span></button>`}
function bindPatientCards(sel){$$(sel+" [data-patient]").forEach(b=>b.addEventListener("click",()=>openPatient(b.dataset.patient)))}
function renderPatientList(){if(!$("#patientList"))return;const q=($("#patientSearch")?.value||"").toLowerCase();const arr=state.patients.filter(p=>[p.name,p.room,p.mrn,p.diagnosis].join(" ").toLowerCase().includes(q));$("#patientList").className=arr.length?"patient-list":"patient-list empty-state";$("#patientList").innerHTML=arr.length?arr.map(patientCard).join(""):"No patients found.";bindPatientCards("#patientList")}
function openPatient(id){currentPatientId=id;const p=state.patients.find(x=>x.id===id);if(!p)return;const visits=state.visits.filter(v=>v.patientId===id).sort((a,b)=>b.created.localeCompare(a.created));const vents=state.ventilator.filter(v=>v.patientId===id).sort((a,b)=>b.created.localeCompare(a.created));const abgs=state.abg.filter(v=>v.patientId===id).sort((a,b)=>b.created.localeCompare(a.created));const tasks=state.tasks.filter(t=>t.patientId===id);
  $("#patientDetail").innerHTML=`<div class="detail-hero"><div class="avatar">${esc(initials(p.name))}</div><h2>${esc(p.name)}</h2><p class="muted">${esc([p.room&&"Room "+p.room,p.mrn&&"Patient ID "+p.mrn].filter(Boolean).join(" · "))}</p><div class="detail-actions"><button class="secondary" data-p-action="visit">＋ Add visit</button><button class="secondary" data-p-action="vent">＋ Ventilator</button><button class="secondary" data-p-action="abg">＋ ABG</button><button class="secondary" data-p-action="edit">Edit</button></div></div>
  <div class="panel"><h3>Patient information</h3><div class="data-grid">${point("Diagnosis",p.diagnosis)}${point("Date of birth",p.dob)}${point("Sex",p.sex)}${point("Room / Bed",p.room)}${point("Admission date",p.admission)}${point("Notes",p.notes)}</div></div>
  <div class="panel"><h3>Visit history <span class="muted">(${visits.length})</span></h3>${visits.length?visits.map(v=>`<div class="record-card"><div class="patient-info"><b>${esc(v.date)} · ${esc(v.time||"")}</b><small>${esc(v.notes||"No notes")}</small></div></div>`).join(""):'<p class="muted">No visits recorded.</p>'}</div>
  <div class="panel"><h3>Ventilator readings <span class="muted">(${vents.length})</span></h3>${vents.length?vents.slice(0,8).map(v=>recordMini(v,["mode","fio2","peep","rr","vt","pip"])).join(""):'<p class="muted">No ventilator readings.</p>'}</div>
  <div class="panel"><h3>ABG results <span class="muted">(${abgs.length})</span></h3>${abgs.length?abgs.slice(0,8).map(v=>recordMini(v,["ph","paco2","pao2","hco3","lactate"])).join(""):'<p class="muted">No ABG results.</p>'}</div>
  <div class="panel"><h3>Tasks <span class="muted">(${tasks.length})</span></h3>${tasks.length?tasks.map(t=>`<p class="muted">${t.done?"✓":"○"} ${esc(t.title)} · ${esc(t.date)}</p>`).join(""):'<p class="muted">No linked tasks.</p>'}</div>
  <button class="danger-outline full" id="deletePatientBtn">Delete patient and linked records</button>`;
  $$("[data-p-action]").forEach(b=>b.addEventListener("click",()=>{const a=b.dataset.pAction;if(a==="visit")openVisitModal(id);if(a==="vent")openVentModal(id);if(a==="abg")openAbgModal(id);if(a==="edit")openPatientModal(id)}));
  $("#deletePatientBtn").addEventListener("click",async()=>{if(!confirm("Delete this patient and all linked visits, readings, tasks and scans? This cannot be undone."))return;state.patients=state.patients.filter(x=>x.id!==id);["visits","ventilator","abg","tasks","scans"].forEach(k=>state[k]=state[k].filter(x=>x.patientId!==id));await persist();navigate("patients");toast("Patient deleted.")});
  navigate("patientDetail");
}
function point(label,val){return `<div class="data-point"><small>${label}</small><b>${esc(val||"—")}</b></div>`}
function recordMini(v,keys){return `<div class="record-card"><div class="patient-info"><b>${esc(v.created)}</b><small>${keys.map(k=>v[k]!=null&&v[k]!==""?`${k.toUpperCase()} ${esc(v[k])}`:"").filter(Boolean).join(" · ")||"Reading saved"}</small></div></div>`}
function openModal(title,body,handler){$("#modalTitle").textContent=title;$("#modalBody").innerHTML=body;modalHandler=handler;$("#modal").showModal()}
function openPatientModal(id){const old=state.patients.find(p=>p.id===id)||{};openModal(id?"Edit patient":"Add patient",`
  <div class="field"><label>Full name *</label><input id="fName" required value="${esc(old.name||"")}" placeholder="Patient name"></div>
  <div class="field-row"><div class="field"><label>Patient ID / MRN</label><input id="fMrn" value="${esc(old.mrn||"")}"></div><div class="field"><label>Room / Bed</label><input id="fRoom" value="${esc(old.room||"")}"></div></div>
  <div class="field-row"><div class="field"><label>Date of birth</label><input id="fDob" type="date" value="${esc(old.dob||"")}"></div><div class="field"><label>Sex</label><select id="fSex"><option value="">Select</option><option ${old.sex==="Male"?"selected":""}>Male</option><option ${old.sex==="Female"?"selected":""}>Female</option><option ${old.sex==="Other"?"selected":""}>Other</option></select></div></div>
  <div class="field"><label>Admission date</label><input id="fAdmission" type="date" value="${esc(old.admission||"")}"></div>
  <div class="field"><label>Diagnosis / Primary problem</label><input id="fDiagnosis" value="${esc(old.diagnosis||"")}"></div>
  <div class="field"><label>Notes</label><textarea id="fNotes" rows="3">${esc(old.notes||"")}</textarea></div>`,async()=>{const name=$("#fName").value.trim();if(!name){toast("Patient name is required.");return}const p={...old,id:old.id||uid(),name,mrn:$("#fMrn").value.trim(),room:$("#fRoom").value.trim(),dob:$("#fDob").value,sex:$("#fSex").value,admission:$("#fAdmission").value,diagnosis:$("#fDiagnosis").value.trim(),notes:$("#fNotes").value.trim(),updated:dateTime()};if(old.id)state.patients=state.patients.map(x=>x.id===old.id?p:x);else state.patients.push(p);$("#modal").close();await persist();if(old.id)openPatient(old.id);toast("Patient saved.")})}
function openVisitModal(patientId){openModal("Add visit",`<div class="field"><label>Date</label><input id="vDate" type="date" value="${today()}"></div><div class="field"><label>Time</label><input id="vTime" type="time" value="${new Date().toTimeString().slice(0,5)}"></div><div class="field"><label>Visit notes</label><textarea id="vNotes" rows="4" placeholder="Assessment, intervention, response…"></textarea></div>`,async()=>{state.visits.push({id:uid(),patientId,date:$("#vDate").value,time:$("#vTime").value,notes:$("#vNotes").value,created:dateTime()});$("#modal").close();await persist();openPatient(patientId);toast("Visit saved.")})}
function openTaskModal(){openModal("Add daily task",`<div class="field"><label>Task *</label><input id="tTitle" placeholder="e.g. Review ventilator settings"></div><div class="field"><label>Due date</label><input id="tDate" type="date" value="${today()}"></div><div class="field"><label>Link to patient</label><select id="tPatient"><option value="">No patient linked</option>${state.patients.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></div>`,async()=>{const title=$("#tTitle").value.trim();if(!title){toast("Enter a task name.");return}state.tasks.push({id:uid(),title,date:$("#tDate").value,patientId:$("#tPatient").value,done:false});$("#modal").close();await persist();toast("Task added.")})}
function openVentModal(patientId){openModal("Ventilator reading",`
  <div class="field"><label>Ventilator mode</label><input id="xMode" placeholder="e.g. VC-AC"></div>
  <div class="field-row"><div class="field"><label>FiO₂ (%)</label><input id="xFio2" type="number" step="0.1"></div><div class="field"><label>PEEP (cmH₂O)</label><input id="xPeep" type="number" step="0.1"></div></div>
  <div class="field-row"><div class="field"><label>Set RR (/min)</label><input id="xRr" type="number" step="1"></div><div class="field"><label>Tidal volume (mL)</label><input id="xVt" type="number" step="1"></div></div>
  <div class="field-row"><div class="field"><label>PIP (cmH₂O)</label><input id="xPip" type="number" step="0.1"></div><div class="field"><label>Plateau pressure</label><input id="xPlat" type="number" step="0.1"></div></div>
  <div class="field-row"><div class="field"><label>Mean airway pressure</label><input id="xMap" type="number" step="0.1"></div><div class="field"><label>Exhaled VT (mL)</label><input id="xExvt" type="number" step="1"></div></div>
  <div class="field-row"><div class="field"><label>Minute ventilation (L/min)</label><input id="xMv" type="number" step="0.1"></div><div class="field"><label>SpO₂ (%)</label><input id="xSpo2" type="number" step="1"></div></div>
  <div class="field"><label>Additional notes</label><textarea id="xNotes" rows="2"></textarea></div>`,async()=>{const obj={id:uid(),patientId,created:dateTime()};["Mode","Fio2","Peep","Rr","Vt","Pip","Plat","Map","Exvt","Mv","Spo2","Notes"].forEach(k=>obj[k.toLowerCase()]=($("#x"+k)?.value||"").trim());state.ventilator.push(obj);$("#modal").close();await persist();openPatient(patientId);toast("Ventilator reading saved.")})}
function openAbgModal(patientId){openModal("ABG result",`
  <div class="field-row"><div class="field"><label>pH</label><input id="aPh" type="number" step="0.001"></div><div class="field"><label>PaCO₂ (mmHg)</label><input id="aPaco2" type="number" step="0.1"></div></div>
  <div class="field-row"><div class="field"><label>PaO₂ (mmHg)</label><input id="aPao2" type="number" step="0.1"></div><div class="field"><label>HCO₃ (mmol/L)</label><input id="aHco3" type="number" step="0.1"></div></div>
  <div class="field-row"><div class="field"><label>Base excess (mmol/L)</label><input id="aBe" type="number" step="0.1"></div><div class="field"><label>Lactate (mmol/L)</label><input id="aLactate" type="number" step="0.1"></div></div>
  <div class="field-row"><div class="field"><label>SaO₂ (%)</label><input id="aSao2" type="number" step="0.1"></div><div class="field"><label>Sample type</label><select id="aType"><option>Arterial</option><option>Venous</option><option>Capillary</option><option>Unknown</option></select></div></div>
  <div class="field"><label>Notes</label><textarea id="aNotes" rows="2"></textarea></div>`,async()=>{const obj={id:uid(),patientId,created:dateTime()};["Ph","Paco2","Pao2","Hco3","Be","Lactate","Sao2","Type","Notes"].forEach(k=>obj[k.toLowerCase()]=($("#a"+k)?.value||"").trim());state.abg.push(obj);$("#modal").close();await persist();openPatient(patientId);toast("ABG result saved.")})}
function renderTasks(){const arr=state.tasks.slice().sort((a,b)=>(a.date||"").localeCompare(b.date||""));$("#taskList").className=arr.length?"task-list":"task-list empty-state";$("#taskList").innerHTML=arr.length?arr.map(t=>`<div class="task-card"><label><input type="checkbox" data-task="${t.id}" ${t.done?"checked":""}><span class="${t.done?"task-done":""}"><b>${esc(t.title)}</b><small class="muted">${esc(t.date)}${t.patientId?" · "+esc(state.patients.find(p=>p.id===t.patientId)?.name||"Patient"):""}</small></span></label><button class="icon-button" data-delete-task="${t.id}">×</button></div>`).join(""):"No tasks yet.";$$("[data-task]").forEach(c=>c.addEventListener("change",async()=>{const t=state.tasks.find(x=>x.id===c.dataset.task);if(t)t.done=c.checked;await persist()}));$$("[data-delete-task]").forEach(b=>b.addEventListener("click",async()=>{state.tasks=state.tasks.filter(t=>t.id!==b.dataset.deleteTask);await persist()}))}
function renderRecords(){const arr=[...state.ventilator.map(x=>({...x,type:"Ventilator"})),...state.abg.map(x=>({...x,type:"ABG"})),...state.scans.map(x=>({...x,type:"Image"}))].sort((a,b)=>b.created.localeCompare(a.created));$("#recordsList").className=arr.length?"record-list":"record-list empty-state";$("#recordsList").innerHTML=arr.length?arr.map(r=>`<div class="record-card"><span class="avatar">${r.type==="ABG"?"A":r.type==="Ventilator"?"V":"▧"}</span><div class="patient-info"><b>${r.type} · ${esc(state.patients.find(p=>p.id===r.patientId)?.name||"Unlinked")}</b><small>${esc(r.created)} · ${esc(r.mode||r.category||"Clinical record")}</small></div></div>`).join(""):"No clinical records yet."}
function populateScanPatients(){$("#scanPatient").innerHTML='<option value="">Select patient (optional)</option>'+state.patients.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join("")}
function handleImage(e){const f=e.target.files?.[0];if(!f)return;if(!f.type.startsWith("image/")){toast("Please choose an image.");return}pendingImage=f;const reader=new FileReader();reader.onload=()=>{pendingImageData=reader.result;$("#scanPreview").innerHTML=`<img src="${reader.result}" alt="Selected clinical image"><p class="tiny muted">${esc(f.name)} · ${(f.size/1024).toFixed(0)} KB</p>`;$("#scanPreview").classList.remove("hidden");$("#saveScanBtn").disabled=false};reader.readAsDataURL(f)}
async function saveScan(){if(!pendingImageData)return;state.scans.push({id:uid(),patientId:$("#scanPatient").value,category:$("#scanType").value,notes:$("#scanNotes").value,created:dateTime(),image:pendingImageData,name:pendingImage.name});await persist();pendingImage=null;pendingImageData=null;$("#cameraInput").value="";$("#photoInput").value="";$("#scanPreview").classList.add("hidden");$("#saveScanBtn").disabled=true;$("#scanNotes").value="";toast("Image saved locally.");}
async function exportBackup(){try{const record=await getVault();const blob=new Blob([JSON.stringify({format:"RCA-ENCRYPTED-BACKUP",exported:new Date().toISOString(),vault:record})],{type:"application/octet-stream"});downloadBlob(blob,"respiratory-care-backup.rca");toast("Encrypted backup exported.")}catch(e){toast("Could not export backup.")}}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}
async function restoreBackup(e){const f=e.target.files?.[0];if(!f)return;try{const data=JSON.parse(await f.text());if(data.format!=="RCA-ENCRYPTED-BACKUP"||!data.vault?.salt)throw Error("Invalid backup");const pass=prompt("Enter the passphrase used when this backup was created:");if(!pass)return;const candidate=await derive(pass,unb64(data.vault.salt));await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(data.vault.iv)},candidate,unb64(data.vault.cipher));if(!confirm("Replace the current workspace with this backup?"))return;await putVault(data.vault);key=candidate;await decryptState(data.vault);renderAll();toast("Backup restored.")}catch(err){toast("Restore failed. Check the backup and passphrase.")}e.target.value=""}
if("serviceWorker" in navigator && location.protocol!=="file:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}))}
init().catch(e=>{console.error(e);toast("Unable to initialize local storage. Open this site over HTTPS.")});
