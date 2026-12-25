let authMode="login";
const state={role:"Student",page:"Dashboard",user:null,backendOnline:false,profile:null,recommendations:[],opportunities:[],applications:[],enrollments:[],portfolio:[],collaborations:[],analytics:null,notifications:[]};
const navs={Student:["Dashboard","Skill Assessment","Skill Profile","Recommendations","Live Market","Opportunities","Applications","Notifications","Learning","Portfolio","Collaboration Hub"],Academician:["Dashboard","Faculty Opportunities","Research","Training","Mentorship","Collaboration Hub"],Industry:["Dashboard","Post Opportunity","Candidates","Opportunities","Training Programs","Collaboration Hub"],Institution:["Dashboard","Skill Gap Analytics","Internships & Placements","Reports","Collaboration Hub"]};
const roleData={Student:"STUDENT PORTAL",Academician:"ACADEMICIAN PORTAL",Industry:"INDUSTRY PORTAL",Institution:"INSTITUTION PORTAL"};const $=id=>document.getElementById(id);

navs.Student.splice(3,0,"Skill Gaps");
for (const [role, list] of Object.entries(navs)) {
  if (role !== "Institution") list.push("Reviews");
  if (!list.includes("Notifications")) list.push("Notifications");
}
let sessionEpoch=0, renderVersion=0, toastTimer, stream, refreshTimer;
const esc = value => String(value ?? "").replace(/[&<>"']/g, c=>({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[c]);
const csvValues = v => Array.isArray(v)?v:String(v||"").split(",").map(x=>x.trim()).filter(Boolean);
const pct = x => Math.max(0,Math.min(100,Number(x)||0));
const when = date => date?new Date(date).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"";
function toast(text){
  if ($("login").open) {
    const m=$("sb-message");
    m.classList.toggle("success",String(text).startsWith("Account created"));
    m.textContent=text;
    m.scrollIntoView({block:"nearest",behavior:"instant"});
    return;
  }
  const el=$($("sheet").open?"sheetStatus":"toast");
  clearTimeout(toastTimer);
  el.textContent=text;
  el.classList.add("show");
  toastTimer=setTimeout(()=>{el.classList.remove("show");el.textContent=""},3500);
}
function fieldError(id,text){
  $(id+"Error").textContent=text;
  $(id).setAttribute("aria-invalid","true");
  $(id).focus();
  toast(text);
}
function clearError(id){
  if (!$(id+"Error")) return;
  $(id+"Error").textContent="";
  $(id).removeAttribute("aria-invalid");
  $("sb-message").textContent="";
}
function selectRole(role){
  $("authRole").value=role;
  document.querySelectorAll("[data-pick]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.pick===role)));
}
function lockAuth(value){
  authSubmitting=value;
  document.querySelectorAll("#login button, #login input").forEach(el=>el.disabled=value);
}
async function startDemo(role){
  if(authSubmitting) return;
  sessionEpoch++;
  lockAuth(true);
  toast("Opening "+role+" demo…");
  try {
    const data=await apiPost("/auth/demo",{role});
    if(!data.token || data.user?.role!==role) throw new Error("Demo account unavailable.");
    sessionStorage.setItem("skillbridge_demo",data.token);
    await enter(data.user);
  } catch(e){toast(e.status===404?"Demo login requires the updated SkillBridge API.":e.message)}
  finally {lockAuth(false)}
}
let portalOpener;
function openLogin(mode="login", role="Student"){
  portalOpener = document.activeElement;
  if (!authSubmitting) {
    selectRole(role);
    setAuthMode(mode);
  }
  if (!$("login").open) $("login").showModal();
  $("login").scrollTop = 0;
  $(authMode==="register" ? "authName" : "authEmail").focus();
}
function showLanding(){
  if ($("login").open) $("login").close();
  $("app").classList.add("hidden");
  $("landing").classList.remove("hidden");
  window.scrollTo({top:0,behavior:"instant"});
  document.querySelector("[data-login]").focus({preventScroll:true});
}
function scrollToId(id){$(id)?.scrollIntoView({behavior:"auto"})}
function setAuthMode(m){
  authMode=m;
  ["authName","authEmail","authPassword"].forEach(clearError);
  document.querySelector(".demo-entry").hidden=m==="register";
  const registration=m==="register";
  for (const [id,enabled] of [["loginTab",!registration],["registerTab",registration]]) {
    $(id).classList.toggle("active",enabled);
    $(id).setAttribute("aria-pressed",String(enabled));
  }
  for (const id of ["authNameWrap","authRoleField","authOrgField"]) {
    $(id).style.display=registration?"grid":"none";
  }
  $("authName").required=registration;
  $("authPassword").autocomplete=registration?"new-password":"current-password";
  $("authPassword").value="";
  $("sb-message").textContent="";
  $("sb-summary").textContent=registration?"Choose a portal for your new account.":"Use your SkillBridge account to continue.";
  $("authSubmit").textContent=registration?"Create SkillBridge account →":"Login to SkillBridge →";
}
let authSubmitting=false;
async function submitAuth(event){
 if(event&&typeof event.preventDefault==="function")event.preventDefault();
 if(authSubmitting)return;
 sessionEpoch++;
 const email=$("authEmail")?.value.trim()||"";
 const password=$("authPassword")?.value||"";
 const name=$("authName")?.value.trim()||"";
 if(!email||!password)return fieldError(!email?"authEmail":"authPassword","Enter email and password");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fieldError("authEmail","Enter a valid email address");
 if(password.length<6)return fieldError("authPassword","Password must be at least 6 characters");
 if(authMode==="register"&&name.length<2)return fieldError("authName","Enter your full name (at least 2 characters)");
 const btn=$("authSubmit");
 if(!btn)return toast("Sign-in form did not load correctly. Refresh and try again.");
 lockAuth(true);
 $("loginTab").disabled=$("registerTab").disabled=true;
 const submittingMode=authMode;
 btn.disabled=true;
 btn.setAttribute("aria-busy","true");
 btn.textContent=submittingMode==="register"?"Creating account…":"Connecting to SkillBridge…";
 try{
  if(submittingMode==="register"){
   await apiPost("/auth/register",{name,email,password,role:$("authRole")?.value||"Student",organization:$("authOrg")?.value.trim()||""});
   $("authEmail").value=email;
   setAuthMode("login");
   if ($("login").open) $("authPassword").focus();
   toast("Account created successfully. Log in with your email and password.");
   return;
  }
  const r=await apiPost("/auth/login",{email,password});
  if(!r||!r.user)throw new Error("The server returned an incomplete login response. Please try again.");
  if(r.token && window.SKILLBRIDGE_API !== "/api")localStorage.setItem("skillbridge_token",r.token);
  localStorage.setItem("skillbridge_user",JSON.stringify(r.user));
  await enter(r.user);
 }catch(e){
  fieldError(e.status===409?"authEmail":"authPassword",e.message);
 }finally{
  lockAuth(false);
  $("loginTab").disabled=$("registerTab").disabled=false;
  if(btn.isConnected){
   btn.disabled=false;
   btn.removeAttribute("aria-busy");
   btn.textContent=authMode==="register"?"Create SkillBridge account →":"Login to SkillBridge →";
  }
 }
}

const glyphs = {
 Dashboard:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
 "Skill Assessment":"M8 5H4v16h16V5h-4M8 3h8v5H8zM8 14l3 3 5-6",
 "Skill Profile":"M4 21v-2a8 6 0 0116 0v2M12 11a4 4 0 100-8 4 4 0 000 8",
 Recommendations:"M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
 "Skill Gaps":"M4 20v-5m8 5V9m8 11V3",
 "Live Market":"M2 12h5l4-9 3 18 4-9h4",
 Opportunities:"M3 7h18v14H3zM9 7V3h6v4M3 12h18m-9-2v4",
 Applications:"M4 4l17-1-6 18-4-8-7-9zm7 9L21 3",
 Learning:"M2 9l10-5 10 5-10 5zM6 12v6l6 3 6-3v-6m4-3v8",
 Portfolio:"M3 5h7l2 3h9v12H3z",
 Notifications:"M4 17h16l-2-3V9a6 6 0 00-12 0v5zM10 20q2 3 4 0",
 Reviews:"M4 4h16v13H9l-5 4zM8 9h8m-8 4h4",
 Reports:"M5 3h10l4 4v14H5zM9 11h6m-6 5h6",
 "Post Opportunity":"M4 4h16v16H4zM12 8v8m-4-4h8",
 exit:"M11 3H4v18h7m-2-9h12m-5-5 5 5-5 5",
 people:"M2 20v-2a7 5 0 0114 0v2M9 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7m7-7a3.5 3.5 0 010 7m1 3q5 0 5 6",
 compass:"M12 22a10 10 0 100-20 10 10 0 000 20m5-15-3 7-7 3 3-7z"
};
function icon(name){
 const key=({"Collaboration Hub":"people",Candidates:"people",Mentorship:"people","Skill Gap Analytics":"Skill Gaps",Training:"Learning","Training Programs":"Learning","Faculty Opportunities":"Opportunities","Internships & Placements":"Applications"})[name]||name;
 return `<svg class="glyph" width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[key]||glyphs.compass}"/></svg>`;
}
const mobile=matchMedia("(max-width:900px)");
function menu(open=false){
  open=mobile.matches && open;
  $("app").classList.toggle("drawer-open",open);
  $("openMenu").setAttribute("aria-expanded",open);
  $("workspace").inert=open;
  $("sidebar").inert=mobile.matches&&!open;
  if(open) $("closeMenu").focus();
  else if(mobile.matches && $("sidebar").contains(document.activeElement)) $("openMenu").focus();
}
mobile.addEventListener("change",()=>menu());
$("openMenu").onclick=()=>menu(true);
$("closeMenu").onclick=$("shade").onclick=()=>menu();
document.addEventListener("keydown",e=>{
  if(!$("app").classList.contains("drawer-open")) return;
  if(e.key==="Escape") menu();
  if(e.key==="Tab"){
    const edge=e.shiftKey?"closeMenu":"signOut";
    if(document.activeElement===$(edge)){
      e.preventDefault();
      $(e.shiftKey?"signOut":"closeMenu").focus();
    }
  }
});
function shell(){
  const n=state.user.name||"User";
  $("rolePill").dataset.role=state.role;
  $("rolePill").textContent=state.role+(demoToken()?" · Demo":"");
  $("userName").textContent=n;
  $("userRole").textContent=state.role;
  $("avatar").textContent=n[0].toUpperCase();
  $("pageEyebrow").textContent=roleData[state.role]+(demoToken()?" / Demo":"");
  $("pageTitle").textContent=state.page==="Learning"?"Learning Hub":state.page;
  $("sideNav").innerHTML=navs[state.role].map(page=>`<button data-go="${page}" ${page===state.page?'aria-current="page"':''}>${icon(page)}${page==="Learning"?"Learning Hub":page}</button>`).join("");
  $("signOut").innerHTML=icon("exit")+"Sign out";
  $("inbox").innerHTML=icon("Notifications");
  badge();
  menu();
}
function badge(){
  $("inbox").classList.toggle("unread",state.notifications.some(n=>!n.is_read));
}
function showSheet(title,body){
  $("sheetTitle").textContent=title;
  $("sheetBody").innerHTML=body;
  $("sheetStatus").textContent="";
  $("sheet").showModal();
  $("sheetBody").scrollTop=0;
  $("closeSheet").focus();
}
$("closeSheet").onclick=()=>$("sheet").close();
$("sheet").addEventListener("click",e=>{
  if(e.target===$("sheet")&&e.clientX<$("sheet").getBoundingClientRect().left) $("sheet").close();
});
$("sheet").addEventListener("close",()=>{
  if(!$("sheet").open){
    clearInterval(refreshTimer);
    $("sheetBody").replaceChildren();
  }
});
const fresh=()=>({user:null,page:"Dashboard",profile:null,notifications:[],opportunities:[],applications:[],recommendations:[],enrollments:[],portfolio:[],collaborations:[],skillGaps:null,learningFocus:"",jobId:null,metrics:null,analytics:null,live:[],pipeline:null});
async function enter(user){
  sessionEpoch++;
  Object.assign(state,fresh(),{user,role:user.role});
  $("landing").classList.add("hidden");
  if($("login").open) $("login").close();
  $("app").classList.remove("hidden");
  await go("Dashboard");
  if(state.user===user) startNotifications(user);
}
function endSession(){
  sessionEpoch++;
  renderVersion++;
  stream?.close();
  clearInterval(refreshTimer);
  $("sheet").close();
  menu();
  Object.assign(state,fresh());
  $("content").replaceChildren();
  $("toast").classList.remove("show");
  sessionStorage.removeItem("skillbridge_demo");
  localStorage.removeItem("skillbridge_user");
  localStorage.removeItem("skillbridge_token");
  showLanding();
}
async function logout(){
  $("signOut").disabled=true;
  try {await apiPost("/auth/logout",{});endSession()}
  catch(e){if(e.status===401)endSession();else toast("Sign out failed. Please try again.")}
  finally{$("signOut").disabled=false}
}
$("signOut").onclick=logout;
async function boot(){
  setAuthMode("login");
  const epoch=sessionEpoch;
  try {
    const u=await apiGet("/auth/me");
    if(epoch===sessionEpoch&&!$("login").open) await enter(u);
  } catch(e){if(epoch===sessionEpoch&&e.status===401) localStorage.removeItem("skillbridge_user")}
}
function startNotifications(user){
  stream?.close();
  if(demoToken() || !window.EventSource) return;
  stream=new EventSource(window.SKILLBRIDGE_API+"/notifications/stream",{withCredentials:true});
  stream.addEventListener("notification",event=>{
    const n=JSON.parse(event.data);
    if(state.user!==user||state.notifications.some(x=>x.id>=n.id)) return;
    state.notifications.unshift(n);
    badge();
    if(!$("sheet").open) toast(n.title+" · "+n.message);
    if(state.page==="Notifications") render();
  });
  stream.onerror=()=>{if(user===state.user){stream.close();setTimeout(()=>{if(state.user===user)startNotifications(user)},15000)}};
}
function skeleton(){
 return `<div role="status" class="loading" aria-label="Loading ${esc(state.page)}"><div class="metrics">${'<div></div>'.repeat(4)}</div><div></div></div>`;
}
async function go(page,focus=""){
  if(!state.user||!navs[state.role].includes(page))return;
  $("sheet").close();
  state.page=page;
  state.learningFocus=focus;
  shell();
  window.scrollTo({top:0,behavior:"instant"});
  $("pageTitle").focus({preventScroll:true});
  await render();
}
async function render(){
  const version=++renderVersion;
  const container=$("content");
  container.setAttribute("aria-busy","true");
  container.innerHTML=skeleton();
  try{
    const view=await pages[state.page]();
    if(version!==renderVersion)return;
    container.innerHTML=view;
    if($("assessmentForm"))previewProfile();
    container.querySelectorAll("[data-catalog]").forEach(initCatalog);
    badge();
  }catch(e){
    if(version===renderVersion)container.innerHTML=empty(e.message,'<button data-act="retry">Try again</button>');
  }finally{if(version===renderVersion)container.setAttribute("aria-busy","false")}
}
const actions={retry:()=>render(),print:()=>window.print()};
document.addEventListener("click",async e=>{
  const b=e.target.closest("[data-go],[data-act]");
  if(!b||b.disabled||b.getAttribute("aria-busy")==="true")return;
  if(b.dataset.go) return go(b.dataset.go,b.dataset.focus||"");
  b.setAttribute("aria-busy","true");
  const epoch=sessionEpoch;
  try {await actions[b.dataset.act](b)}
  catch(error){if(epoch===sessionEpoch)toast(error.message)}
  finally{b.removeAttribute("aria-busy")}
});
function empty(text,action=""){return `<div class="empty"><p>${esc(text)}</p>${action}</div>`}
function link(page,label=page,primary=false){
  return `<button data-go="${page}" class="${primary?'primary':''}">${esc(label)} →</button>`;
}
function section(title,action=""){return `<div class="section-title"><h2>${esc(title)}</h2>${action}</div>`}
function metrics(rows){
  return `<div class="metrics">${rows.map(([title,value,note,symbol])=>`<article class="metric card"><div>${icon(symbol)}${esc(title)}</div><strong>${esc(value??"—")}</strong><small>${esc(note)}</small></article>`).join("")}</div>`;
}
function table(headings,rows){
  if(!rows.length) return empty("No records yet.");
  return `<div class="scroll-table" role="region" aria-label="${esc(headings.join(', '))}" tabindex="0"><table><thead><tr>${headings.map(h=>`<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function bar(label,percent,detail,color=""){
  return `<div class="bar" style="--fill:${color||'var(--emerald)'}"><div>${esc(label)}<b>${esc(detail)}</b></div><div class="track"><i style="width:${pct(percent)}%"></i></div></div>`;
}
function chips(list,kind=""){
  return list.map(x=>`<span class="chip ${kind}">${kind==="have"?"✓ ":""}${esc(x)}</span>`).join("");
}
const factors=[
 ["skill_coverage","Skill coverage",55,"#10b981"],
 ["semantic_similarity","Semantic similarity",20,"#9790ff"],
 ["technical","Technical skills",15,"#48bef4"],
 ["soft_skills","Soft skills",10,"#f6b454"]
];
function matchChart(o){
  const score=o.score_breakdown;
  if(!score) return `<strong>${pct(o.match)}% match</strong>`;
  let offset=0;
  const segments=factors.map(([key,label,max,color])=>{
    const length=Math.min(max,pct(score[key]));
    const arc=`<circle cx="60" cy="60" r="51" pathLength="100" stroke="${color}" stroke-dasharray="${length} 100" stroke-dashoffset="-${offset}"/>`;
    offset+=length;
    return arc;
  });
  const interest=Object.hasOwn(score,"career_interest");
  const adj=pct(score.career_interest);
  if(interest)segments.push(`<circle cx="60" cy="60" r="51" pathLength="100" stroke="#f291b4" stroke-dasharray="${adj} 100" stroke-dashoffset="-${offset}"/>`);
  return `<div class="score-chart"><div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="51" stroke="var(--border-subtle)"/>${segments.join("")}</svg><strong>${pct(o.match)}%</strong><small>Match</small></div>
    <div class="factors">${factors.map(([key,label,max,color])=>{
      const limit=interest?max*.85:max;
      return bar(label,pct(score[key])/limit*100,pct(score[key])+" pts",color);
    }).join("")}${interest?bar("Career interests",adj/15*100,adj+" pts","#f291b4"):""}</div></div>
    <p class="muted">${o.matched_skills.length} of ${o.matched_skills.length+o.missing_skills.length} skills matched. ${interest?"Career interests contribute up to 15 points. ":""}The total uses unrounded points.</p>`;
}
async function loadBackendData(){
  const user=state.user;
  const [opportunities,notifications]=await Promise.all([apiGet("/opportunities/all"),apiGet("/notifications")]);
  if(state.user!==user)return;
  const data={opportunities,notifications};
  if(user.role==="Student"){
    [data.recommendations,data.applications,data.profile,data.enrollments,data.portfolio,data.skillGaps]=await Promise.all(
      ["/recommendations","/applications/me","/skill-profiles/me","/learning/me","/portfolio","/skill-gaps"].map(apiGet));
  }else data.metrics=await portalGet("/portal/metrics");
  if(state.user===user)Object.assign(state,data,{backendOnline:true});
}
async function dashboard(){
  await loadBackendData();
  return state.role==="Student"?studentDash():roleDashboard();
}
function profileCompletion(p){
  if(!p)return 0;
  return [p.technical_score,p.soft_score,p.skills.length,p.strengths.length,p.interests.length].filter(Boolean).length*20;
}
function studentDash(){
  const top=state.profile&&state.recommendations[0];
  const n=state.enrollments.filter(x=>x.status==="Completed").length;
  const kpi=metrics([["Profile completion",profileCompletion(state.profile)+"%","Assessment inputs","Skill Profile"],
    ["Best match",top?top.match+"%":"—","Across available roles","Recommendations"],
    ["Applications",state.applications.length,"Including tracked roles","Applications"],
    ["Learning",state.enrollments.length,n+" completed","Learning"]]);
  const fallback=state.profile?empty("No roles available yet.",link("Opportunities")):
    empty("Add skills and a target role to see your first match.",link("Skill Assessment","Start assessment",true));
  return kpi+`<div class="split"><article class="card feature">${top?`<div class="eyebrow">Best opportunity match</div><h2>${esc(top.title)}</h2>${matchChart(top)}<div class="actions">${detailButton(top,"View opportunity",true)}${link("Recommendations","All matches")}</div>`:fallback}</article>
    <article class="card"><div class="eyebrow">Next steps</div><h2>Learning plan</h2>
    ${state.enrollments.slice(0,3).map(x=>bar(x.item?.title,x.progress,x.progress+"%")).join("")||'<p>Pick a course to track your progress here.</p>'}
    ${top?.missing_skills.length?`<div class="callout"><small>Missing from your best match</small><div class="chips">${chips(top.missing_skills,"gap")}</div>${practice(top.missing_skills[0])}</div>`:""}
    ${link("Learning","Learning Hub")}</article></div>`+
    section("Opportunities",link("Opportunities","View all"))+cards((state.profile?state.recommendations:state.opportunities).slice(0,3));
}
function practice(skill){
 return `<button data-go="Learning" data-focus="${esc(skill)}">Practice in Learning Hub →</button>`;
}
function profile(){
 const p=state.profile;
 if(!p)return empty("Complete your assessment first.",link("Skill Assessment","Start assessment",true));
 return `<div class="split"><article class="card"><div class="eyebrow">${esc(state.user.name)}</div>${section("Your skills",link("Skill Assessment","Edit"))}
   <div class="chips">${chips(p.skills,"have")}</div>${bar("Technical skills",p.technical_score,p.technical_score+"%")}${bar("Communication",p.soft_score,p.soft_score+"%","#9790ff")}
   <h3>Strengths</h3>${chips(p.strengths)||"—"}<h3>Career interests</h3>${chips(p.interests)||"—"}</article>
   <article class="card"><div class="eyebrow">Top match</div>${state.recommendations[0]?`<h2>${esc(state.recommendations[0].title)}</h2>${matchChart(state.recommendations[0])}`:""}${link("Recommendations","Explore matches",true)}</article></div>`+gapCards(3);
}
function gapCards(limit=10){
 const priority=state.skillGaps?.priority_gaps||[];
 const skills=[...new Set([...(state.recommendations[0]?.missing_skills||[]),...(state.profile?.gaps||[]),...priority.map(x=>x.skill)].map(x=>x.toLowerCase()))]
   .filter(skill=>!state.profile?.skills.some(x=>x.toLowerCase()===skill));
 return section("Skills to build",limit===3?link("Skill Gaps","All gaps"):link("Skill Assessment","Update skills"))+
  `<div class="grid">${skills.slice(0,limit).map(skill=>{
    const item=priority.find(x=>x.skill.toLowerCase()===skill);
    return `<article class="card"><h3>${esc(skill)}</h3>${item?bar("Priority",item.priority,item.market_demand+" listings","#efb558"):"<p>Practice this skill in your next project.</p>"}${practice(skill)}</article>`;
  }).join("")||empty("No gaps identified yet.",link("Learning","Browse learning"))}</div>`;
}


function assessment(){
  const p=state.profile||{technical_score:60,soft_score:60};
  return `<div class="split"><form class="card" id="assessmentForm">
    <h2>Build your skill profile</h2><p>Rate your skills from 0 to 100. Separate list items with commas.</p>
    <div class="pair"><label>Technical proficiency<input type="number" min="0" max="100" step="any" required id="tech" value="${pct(p.technical_score)}"></label>
    <label>Communication & teamwork<input type="number" min="0" max="100" step="any" required id="soft" value="${pct(p.soft_score)}"></label></div>
    ${[["skills","Current skills","Python, SQL, Git"],["strengths","Strengths","Problem solving, API design"],["gaps","Skills to improve","Integration testing"],["interests","Career interests","Backend developer"]].map(([id,name,hint])=>`<label>${name}<input id="${id}" placeholder="${hint}" value="${esc((p[id]||[]).join(", "))}" ${id==="skills"||id==="interests"?"required":""}></label>`).join("")}
    <button class="primary" id="assessmentSubmit">Save profile & find matches →</button></form>
    <article class="card"><div class="eyebrow">Profile preview</div><div id="preview"></div></article></div>`;
}
function formProfile(){
 return {technical_score:Number($("tech").value),soft_score:Number($("soft").value),
   ...Object.fromEntries(["skills","strengths","gaps","interests"].map(id=>[id,[...new Set(csvValues($(id).value))]]))};
}
function previewProfile(){
 const p=formProfile();
 $("preview").innerHTML=`<h2>${p.skills.length} skills</h2>${bar("Profile completion",profileCompletion(p),profileCompletion(p)+"%")}<div class="chips">${chips(p.skills,"have")}</div><h3>Practice next</h3>${chips(p.gaps,"gap")||"Add a learning goal."}`;
}
$("content").addEventListener("input",e=>{if(e.target.closest("#assessmentForm"))previewProfile()});
const forms={
 async assessmentForm(form){
   const p=formProfile();
   if(!p.skills.length||!p.interests.length)throw Error("Add at least one skill and one career interest.");
   const saved=await apiPut("/skill-profiles",p);
   if(!form.isConnected)return;
   state.profile=saved;
   toast("Profile saved");
   await go("Skill Profile");
 },
 async projectForm(form){
   const data=Object.fromEntries(new FormData(form));
   const item=await apiPost("/portfolio",{...data,skills:csvValues(data.skills),kind:"Project"});
   if(!form.isConnected)return;
   state.portfolio.unshift(item);
   $("sheet").close();
   toast("Portfolio item added");
   await go("Portfolio");
 }
};
document.addEventListener("submit",async e=>{
 if(e.target.matches(".progress-form")){
   e.preventDefault();
   e.target.querySelector("[data-act=progress]").click();
   return;
 }
 const form=e.target, handler=forms[form.id];
 if(!handler)return;
 e.preventDefault();
 if(form.getAttribute("aria-busy")==="true")return;
 const button=form.querySelector("button:not([type=button])");
 form.setAttribute("aria-busy","true");
 if(button)button.disabled=true;
 try{await handler(form)}
 catch(error){if(form.isConnected)toast(error.message)}
 finally{form.removeAttribute("aria-busy");if(button)button.disabled=false}
});
async function learning(){
 const [items,enrolled]=await Promise.all([apiGet("/learning"),apiGet("/learning/me")]);
 const focus=state.learningFocus;
 const rows=items.filter(x=>!focus||[x.title,...x.skills].some(s=>s.toLowerCase().includes(focus.toLowerCase())));
 const brief=focus?`<article class="card feature"><span class="eyebrow">Practice brief</span>${section(focus,'<button data-go="Learning">All modules</button>')}
 <p>${/test|api/i.test(focus)?"Create a task through your API, retrieve it in a second request and test one invalid input. Document the expected and actual responses.":`Build a small feature using ${esc(focus)}. Document the problem, implementation and one test that demonstrates success.`}</p>
 <div class="actions"><button data-act="project" data-skill="${esc(focus)}">Add evidence</button>${link("Reviews","Ask for a review")}</div></article>`:"";
 return brief+section(focus?"Related modules":"Your modules")+'<div class="grid">'+(rows.map(x=>{
   const registration=enrolled.find(e=>e.item?.id===x.id);
   return `<article class="card"><span class="eyebrow">${esc(x.kind)}</span><h3>${esc(x.title)}</h3><p>${esc(x.provider)}</p><div class="chips">${chips(x.skills)}</div>
   ${registration?`${bar(registration.status,registration.progress,registration.progress+"%")}<form id="progress-${registration.id}" class="progress-form">
   <label>Progress (%)<input type="number" min="0" max="100" required value="${registration.progress}"></label><button type="button" data-act="progress" data-id="${registration.id}">Update</button></form>`:
   `<button class="primary" data-act="enroll" data-id="${x.id}">Enroll →</button>`}</article>`;
 }).join("")||empty(focus?"No course matches this skill yet. Use the practice brief above.":"No courses are available yet.",focus?link("Learning","See all modules"):""))+"</div>";
}
function portfolio(){
 return section(state.user.name+" · Portfolio",'<div class="actions"><button data-act="print">Print / Save PDF</button><button class="primary" data-act="project">+ Add project</button></div>')+
  '<div class="grid">'+(state.portfolio.map(x=>`<article class="card"><span class="chip ${x.verified?"have":""}">${x.verified?"✓ Verified":"Self-reported"}</span><h3>${esc(x.title)}</h3><p>${esc(x.description)}</p>${chips(x.skills)}</article>`).join("")||empty("Add your first project and describe your contribution."))+'</div>';
}
Object.assign(actions,{
 project(b){
   showSheet("Add portfolio evidence",`<form id="projectForm"><label>Project title<input name="title" required maxlength="200" pattern=".*\\S.*"></label><label>What did you build and test?<textarea required name="description"></textarea></label><label>Skills, separated by commas<input name="skills" value="${esc(b.dataset.skill||state.profile?.skills.join(", "))}"></label><button class="primary">Save project</button></form>`);
 },
 async enroll(b){
   await apiPost("/learning/"+b.dataset.id+"/enroll",{});
   if(b.isConnected){toast("Enrolled");await render()}
 },
 async progress(b){
   if(!b.form.reportValidity())return;
   await apiPatch("/learning/"+b.dataset.id,{progress:Number(b.form.querySelector("input").value)});
   if(b.isConnected){toast("Progress saved");await render()}
 },
 async read(b){
   await apiPatch("/notifications/"+(b.dataset.id?b.dataset.id+"/read":"read-all"),{});
   if(b.isConnected)await render();
 }
});
async function notifications(){
 const user=state.user;
 const list=await apiGet("/notifications");
 if(state.user===user&&state.page==="Notifications")state.notifications=list;
 return section("Recent activity",list.some(n=>!n.is_read)?'<button data-act="read">Mark all read</button>':"")+
   (list.map(n=>`<article class="card notification ${n.is_read?"":"new"}"><div><small>${esc(when(n.date))}</small><h3>${esc(n.title)}</h3><p>${esc(n.message)}</p></div><div class="actions">${n.type==="review"?link("Reviews","See reviews"):""}${n.is_read?"":`<button data-act="read" data-id="${n.id}">Mark read</button>`}</div></article>`).join("")||empty("No notifications yet."));
}
const pages={
 Dashboard:dashboard,Notifications:notifications,"Skill Assessment":assessment,
 "Skill Profile":async()=>{await loadBackendData();return profile()},
 "Skill Gaps":async()=>{await loadBackendData();return gapCards()},
 Learning:learning,Portfolio:async()=>{const user=state.user;const list=await apiGet("/portfolio");if(user===state.user)state.portfolio=list;return portfolio()}
};
window.addEventListener("DOMContentLoaded",()=>{
  $("authForm").addEventListener("submit",submitAuth);
  boot();
});

