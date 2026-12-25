let authMode="login";
let toastTimer;
const esc = value => String(value ?? "").replace(/[&<>"']/g, c=>({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[c]);
function externalUrl(url){
  try {
    const link=new URL(url);
    return ["https:","http:"].includes(link.protocol) ? esc(link.href) : "";
  }catch{return ""}
}
const state={role:"Student",page:"Dashboard",user:null,backendOnline:false,profile:null,recommendations:[],opportunities:[],applications:[],enrollments:[],portfolio:[],collaborations:[],analytics:null,notifications:[]};
const navs={Student:["Dashboard","Skill Assessment","Skill Profile","Skill Gaps","Recommendations","Live Market","Opportunities","Applications","Notifications","Learning","Portfolio","Collaboration Hub"],Academician:["Dashboard","Faculty Opportunities","Research","Training","Mentorship","Collaboration Hub"],Industry:["Dashboard","Post Opportunity","Candidates","Opportunities","Training Programs","Collaboration Hub"],Institution:["Dashboard","Skill Gap Analytics","Internships & Placements","Reports","Collaboration Hub"]};
const roleData={Student:"STUDENT PORTAL",Academician:"ACADEMICIAN PORTAL",Industry:"INDUSTRY PORTAL",Institution:"INSTITUTION PORTAL"};const $=id=>document.getElementById(id);
function toast(x){
  if ($("login").open) {
    const message = $("sb-message");
    message.classList.toggle("success", String(x).startsWith("Account created"));
    message.textContent = x;
    message.scrollIntoView({block:"nearest",behavior:"instant"});
    return;
  }
  $("toast").textContent=x;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2200);
}
let portalOpener;
function openLogin(mode="login", role="Student"){
  portalOpener = document.activeElement;
  if (!authSubmitting) {
    $("authRole").value = role || "Student";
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
 const email=$("authEmail")?.value.trim()||"";
 const password=$("authPassword")?.value||"";
 const name=$("authName")?.value.trim()||"";
 if(!email||!password)return toast("Enter email and password");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return toast("Enter a valid email address");
 if(password.length<6)return toast("Password must be at least 6 characters");
 if(authMode==="register"&&name.length<2)return toast("Enter your full name (at least 2 characters)");
 const btn=$("authSubmit");
 if(!btn)return toast("Sign-in form did not load correctly. Refresh and try again.");
 authSubmitting=true;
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
  setTabToken(r.token);
  let me;
  try {me=await apiGet("/auth/me")}
  catch(e){setTabToken("");throw new Error(e.status===401?"Could not save the login session. Allow cookies for this site and try again.":e.message)}
  if(me.id!==r.user.id)throw new Error("The active account changed. Refresh before signing in again.");
  await enter(me);
 }catch(e){
  toast(e&&e.message?e.message:"Request failed. Please try again.");
  console.error("SkillBridge authentication failed:",e);
 }finally{
  authSubmitting=false;
  $("loginTab").disabled=$("registerTab").disabled=false;
  if(btn.isConnected){
   btn.disabled=false;
   btn.removeAttribute("aria-busy");
   btn.textContent=authMode==="register"?"Create SkillBridge account →":"Login to SkillBridge →";
  }
 }
}
async function enter(user){++sessionVersion;state.user=user;state.role=user.role;state.page="Dashboard";$("landing").classList.add("hidden");if ($("login").open) $("login").close();
 $("app").classList.remove("hidden");
 window.scrollTo({top:0,behavior:"instant"});
 $("pageTitle").tabIndex=-1;
 $("pageTitle").focus({preventScroll:true});
 shell();state.opportunities=[];$("content").textContent="Loading your workspace…";
 await loadBackendData();if(user!==state.user)return;startNotificationStream();await render()}
function shell(){$("rolePill").textContent=state.role.toUpperCase();const n=state.user?.name||"User";$("userName").textContent=n;$("userRole").textContent=state.role;$("avatar").textContent=(n.trim()[0]||"U").toUpperCase();$("sideNav").innerHTML=navs[state.role].map(x=>`<button class="${x===state.page?"active":""}" onclick="go('${esc(x)}')">${esc(x)}</button>`).join("")}
let notificationSource=null, pollTimer, renderVersion=0, sessionVersion=0;
function endSession(){
  ++sessionVersion;
  ++renderVersion;
  clearInterval(pollTimer);
  notificationSource?.close();
  notificationSource=null;
  setTabToken("");
  Object.assign(state,{user:null,backendOnline:false,profile:null,skillGaps:null,analytics:null,
    recommendations:[],opportunities:[],applications:[],enrollments:[],portfolio:[],
    collaborations:[],notifications:[]});
  window.selectedOpportunityId=null;
  $("content").replaceChildren();
  setMenu(false);
  showLanding();
}
async function logout(){
  try { await apiPost("/auth/logout",{}); }
  catch(e) { toast("Sign-out failed. Please retry before leaving this device."); return; }
  endSession();
}
async function boot(){
  setAuthMode("login");
  const epoch=sessionVersion;
  try {
    const user=await apiGet("/auth/me");
    if(epoch===sessionVersion && !authSubmitting && !$("login").open) await enter(user);
  } catch(e) {
    if(epoch===sessionVersion && e.status===401 && !authSubmitting) setTabToken("");
  }
}
function startNotificationStream(){
  notificationSource?.close();
  clearInterval(pollTimer);
  const user=state.user;
  if(!user)return;
  let latest=Math.max(0,...state.notifications.map(n=>n.id));
  async function receive(n){
    if(user!==state.user || !n || n.id<=latest) return;
    latest=n.id;
    state.notifications=[n,...state.notifications.filter(x=>x.id!==n.id)].slice(0,50);
    toast(n.title+": "+n.message);
    try {
      if(n.type==="application" && user.role==="Student"){
        const items=await apiGet("/applications/me");
        if(user!==state.user)return;
        state.applications=items;
      }
      if(["Notifications","Applications","Recommendations","Dashboard"].includes(state.page))await render();
    } catch(e){if(user===state.user)toast(e.message)}
  }
  function poll(){
    pollTimer=setInterval(async()=>{
      if(document.hidden || user!==state.user)return;
      try{
        const rows=await apiGet("/notifications");
        if(user!==state.user || !rows.length || rows[0].id<=latest)return;
        state.notifications=rows;
        await receive(rows[0]);
      }catch{}
    },30000);
  }
  if(!sameOriginApi || !window.EventSource) return poll();
  const stream=new EventSource(window.SKILLBRIDGE_API+"/notifications/stream?after="+latest);
  notificationSource=stream;
  stream.addEventListener("notification",event=>{
    try { receive(JSON.parse(event.data)); } catch {}
  });
  stream.onerror=()=>{
    stream.close();
    if(notificationSource===stream && user===state.user){notificationSource=null;poll()}
  };
}


async function loadNotifications(){try{state.notifications=await apiGet("/notifications")}catch(e){state.notifications=[]}}
async function markNotification(id){try{await apiPatch("/notifications/"+id+"/read",{});await loadNotifications();render()}catch(e){toast(e.message)}}
async function markAllNotifications(){try{await apiPatch("/notifications/read-all",{});await loadNotifications();render()}catch(e){toast(e.message)}}
async function notifications(){await loadNotifications();return `<div class="section-title"><div><h2>Notifications</h2><p class="muted">Persistent activity with live updates.</p></div><button class="btn-sm primary" onclick="markAllNotifications()">Mark all read</button></div><div class="grid">${state.notifications.map(n=>`<div class="card ${n.is_read?"":"notification-unread"}"><span class="tag">${esc(n.type)}</span><h3>${esc(n.title)}</h3><p>${esc(n.message)}</p><span class="muted">${new Date(n.date).toLocaleString()}</span>${n.is_read?"":"<button class=\"btn-sm\" onclick=\"markNotification("+n.id+")\">Mark read</button>"}</div>`).join("")||empty("No notifications yet.")}</div>`}
async function loadBackendData(){
  const user=state.user;
  if(!user)return;
  const pending={
    opportunities:"/opportunities/all",notifications:"/notifications",
    collaborations:"/collaborations?role_name="+encodeURIComponent(user.role)
  };
  if(user.role==="Student")Object.assign(pending,{
    recommendations:"/recommendations",applications:"/applications/me",profile:"/skill-profiles/me",
    enrollments:"/learning/me",portfolio:"/portfolio",skillGaps:"/skill-gaps"
  });
  if(user.role==="Institution")pending.analytics="/analytics";
  const failures=[];
  const result={};
  await Promise.all(Object.entries(pending).map(async ([key,path])=>{
    try {result[key]=await apiGet(path)}
    catch(e){
      if(key==="opportunities"){
        try{
          const data=await apiGet("/opportunities");
          result[key]=Array.isArray(data)?data:data.items;
          if(Array.isArray(result[key]))return;
        }catch{}
      }
      failures.push(key);
    }
  }));
  if(user!==state.user)return;
  if(result.opportunities)result.opportunities=result.opportunities.map(normalize);
  if(result.recommendations)result.recommendations=result.recommendations.map(normalize);
  Object.assign(state,result);
  state.backendOnline=!failures.length;
  state.localRanking=failures.includes("recommendations");
  if(state.localRanking)state.recommendations=buildLocalRecommendations(state.opportunities,state.profile);
  if(failures.length)toast("Could not refresh "+failures.join(", ")+". Please retry.");
}


function buildLocalRecommendations(items,profile){
 const p=profile||{},have=csvValues(p.skills).map(x=>x.toLowerCase()),interests=csvValues(p.interests).map(x=>x.toLowerCase());
 return (items||[]).filter(o=>o.status!=="Closed").map(o=>{
  const skills=skillList(o.skills),matched=skills.filter(x=>have.some(h=>h===x.toLowerCase()||h.includes(x.toLowerCase())||x.toLowerCase().includes(h))),missing=skills.filter(x=>!matched.includes(x));
  const coverage=skills.length?Math.round(matched.length/skills.length*100):0;
  const context=[o.title,o.type,o.provider,o.description].join(" ").toLowerCase();
  const interest=interests.length?Math.round(interests.filter(x=>context.includes(x)).length/interests.length*100):0;
  const match=Math.round(coverage*.65+Number(p.technical_score||0)*.2+Number(p.soft_score||0)*.05+interest*.1);
  return {...o,match,skill_coverage:coverage,matched_skills:matched,missing_skills:missing,career_interest_match:interest,source_category:o.source_category||"skillbridge_industry"};
 }).sort((a,b)=>b.match-a.match||b.skill_coverage-a.skill_coverage).slice(0,100);
}
function normalize(o){return {...o,skills:Array.isArray(o.skills)?o.skills.join(" · "):String(o.skills||""),match:o.match==null?undefined:Number(o.match)}}
async function go(p){
  if(!state.user || !navs[state.role].includes(p))return;
  setMenu(false);
  state.page=p;
  shell();
  window.scrollTo({top:0,behavior:"instant"});
  $("pageTitle").focus({preventScroll:true});
  await render();
}
async function render(){
  if(!state.user)return;
  const version=++renderVersion;
  const target=$("content");
  $("pageEyebrow").textContent=roleData[state.role];
  $("pageTitle").textContent=state.page;
  target.setAttribute("aria-busy","true");
  target.textContent="Loading…";
  try{
    const html=await (pages[state.page]||dashboard)();
    if(version===renderVersion) target.innerHTML=html;
  }catch(e){
    if(version===renderVersion)target.innerHTML=empty(e.message)+'<button class="btn-sm" onclick="render()">Try again</button>';
  }finally{
    if(version===renderVersion)target.setAttribute("aria-busy","false");
  }
}
function stat(t,v,s){return `<div class="card"><span class="muted">${t}</span><div class="metric">${v}</div><span class="muted">${esc(s)}</span></div>`}
function dashboard(){if(state.role==="Student")return studentDash();if(state.role==="Industry")return industryDash();if(state.role==="Institution")return institutionDash();return academicDash()}
function studentDash(){return `<div class="grid grid4">${stat("Profile",profileCompletion(state.profile)+"%","Skill profile")}${stat("Best match",state.profile&&state.recommendations[0]?state.recommendations[0].match+"%":"—","Skill ranking")}${stat("Applications",state.applications.length,"Tracked")}${stat("Learning",state.enrollments.length,"Enrolled")}</div><div class="section-title"><h2>Recommended for you</h2><button class="btn-sm" onclick="go('Recommendations')">View all</button></div><div class="grid">${(state.profile?state.recommendations:[]).slice(0,3).map(opCard).join("")||empty("Complete your skill assessment to generate recommendations.")}</div>`}
function academicDash(){
  const items=state.collaborations;
  return `<div class="grid grid4">${stat("Faculty opportunities",items.length,"Available to faculty")}${["Research","Training","Mentorship"].map(k=>stat(k,domainItems(k).length,"Available now")).join("")}</div><div class="section-title"><h2>Faculty opportunities</h2></div>${collabCards(items)}`
}
function industryDash(){
  const mine=state.opportunities.filter(o=>o.owner_id===state.user.id);
  return `<div class="grid grid4">${stat("My open roles",mine.length,"Published by you")}${stat("Open opportunities",state.opportunities.length,"Across SkillBridge")}${stat("Training",mine.filter(o=>o.type==="Training").length,"Published by you")}${stat("Notifications",state.notifications.filter(n=>!n.is_read).length,"Unread")}</div><div class="card"><h2>Talent pipeline</h2><button class="btn-sm primary" onclick="go('${mine.length?"Candidates":"Post Opportunity"}')">${mine.length?"Review candidates":"Post an opportunity"}</button></div>`
}
function institutionDash(){const a=state.analytics;return `<div class="grid grid4">${stat("Students",a?.students??"—","Registered")}${stat("Profiles",a?.profiles??"—","Coverage "+(a?.profile_completion??0)+"%")}${stat("Applications",a?.applications??"—","Tracked")}${stat("Selected",a?.selected??"—","Outcomes")}</div><div class="cards2"><div class="card"><h3>Student skill supply</h3><p class="muted">${(a?.top_student_skills||[]).map(x=>esc(x[0])+" ("+x[1]+")").join(" · ")||"No data"}</p></div><div class="card"><h3>Industry demand</h3><p class="muted">${(a?.industry_demand||[]).map(x=>esc(x[0])+" ("+x[1]+")").join(" · ")||"No data"}</p></div></div>`}
function sourceBadge(o){if(o.source_category==="live_external")return "<span class=\"tag\">🟢 Live external opportunity</span>";if(o.source_category==="skillbridge_industry")return "<span class=\"tag\">🔵 SkillBridge industry opportunity</span>";if(o.source_category==="demo")return "<span class=\"tag\">⚪ Demo / test opportunity</span>";if(o.source_category==="recommended")return "<span class=\"tag\">🟣 Recommended for you</span>";return "<span class=\"tag\">SkillBridge opportunity</span>"}
function skillList(value){return Array.isArray(value)?value.filter(Boolean):String(value||"").split(" · ").map(x=>x.trim()).filter(Boolean)}
function opCard(o){
 const skills=skillList(o.skills),external=String(o.source_category||"")==="live_external",recommended=Boolean(o.is_recommended),best=recommended&&Number(o.rank||0)===1,tracked=(state.applications||[]).some(a=>String(a.opportunity?.market_job_id||"")===String(o.market_job_id||"")&&a.source_category==="live_external");
 const matched=csvValues(o.matched_skills),missing=csvValues(o.missing_skills),badge=recommended?'<span class="tag recommendation-tag">🟣 Recommended for you</span>':sourceBadge(o);
 const applied=state.applications.some(a=>a.opportunity?.id===o.id);
 const action=state.role==="Industry"?(o.owner_id===state.user.id?`<button class="btn-sm" onclick="window.selectedOpportunityId=${Number(o.id)};go('Candidates')">Candidates</button>`:""):applied&&!external?'<button class="btn-sm" disabled>Applied ✓</button>':external?(tracked?'<button class="btn-sm" disabled>Tracked ✓</button>':`<button class="btn-sm primary" onclick="trackMarketJob(${o.market_job_id||0})">Track & Apply →</button>`):`<button class="btn-sm primary" onclick="apply(${Number(o.id)||0})">${o.source_category==="demo"?"Apply to demo":"Apply"}</button>`;
 return `<div class="card op-card ${best?"best-match-card":""}">${best?'<div class="best-match-ribbon">✦ BEST MATCH FOR YOU</div>':""}${badge}<span class="tag">${esc(o.type||"Opportunity")}</span><h3>${esc(o.title||"Untitled opportunity")}</h3><p class="muted">${esc(o.provider||o.company||"SkillBridge")} · ${esc(o.location||"Flexible")}</p><div class="row">${skills.slice(0,7).map(x=>`<span class="tag">${esc(x)}</span>`).join("")}</div>${recommended?`<div class="match-summary"><div><span class="muted">Overall fit</span><strong>${Number(o.match||0)}%</strong></div><div><span class="muted">Skill coverage</span><strong>${Number(o.skill_coverage||0)}%</strong></div></div><div class="progress"><i style="width:${Math.max(0,Math.min(100,Number(o.match||0)))}%"></i></div><div class="match-detail-grid"><div><b>Skills you have</b><p>${esc(matched.join(" · ")||"No direct skill matches yet")}</p></div><div><b>Skills to build</b><p>${esc(missing.join(" · ")||"No listed skill gaps — review the full requirements")}</p></div></div>`:""}<div class="footer"><span class="match">${state.role==="Student"&&state.profile&&o.match!==undefined?Number(o.match)+"% match":"Open"}</span>${action}</div></div>`
}
async function apply(id){if(!id)return toast("Opportunity ID is missing");try{await apiPost("/applications",{opportunity_id:id});toast("Application submitted");await loadBackendData();go("Applications")}catch(e){toast(e.message)}}
async function trackMarketJob(id){if(!id)return toast("Live opportunity ID is missing");try{await apiPost("/applications",{market_job_id:id});toast("Added to Applications — open the employer site to finish");await loadBackendData();go("Applications")}catch(e){toast(e.message)}}
function csvValues(value){return Array.isArray(value)?value.filter(Boolean):String(value||"").split(",").map(x=>x.trim()).filter(Boolean)}
function profileCompletion(p){if(!p)return 0;const checks=[Number(p.technical_score)>0,Number(p.soft_score)>0,csvValues(p.skills).length>0,csvValues(p.strengths).length>0,csvValues(p.interests).length>0];return Math.round(checks.filter(Boolean).length/checks.length*100)}
function assessment(){const p=state.profile||{technical_score:55,soft_score:55,skills:[],strengths:[],gaps:[],interests:[]};const tech=Number(p.technical_score||55),soft=Number(p.soft_score||55);const option=(value,label,current)=>`<option value="${value}" ${Math.abs(Number(current)-value)<8?"selected":""}>${label}</option>`;return `<div class="assessment-layout"><div class="card assessment-intro"><span class="eyebrow">YOUR CAREER COMPASS</span><h2>Build your effective profile</h2><p class="muted">Tell us what you know, where you are strong, and what you want to become. SkillBridge uses this profile to rank opportunities and identify the most useful skills to build next.</p><div class="assessment-steps"><div><b>01</b><span>Assess your current skills</span></div><div><b>02</b><span>Find your best-fit opportunities</span></div><div><b>03</b><span>Close priority skill gaps</span></div></div><div class="card assessment-preview"><span class="muted">LIVE PROFILE PREVIEW</span><div class="assessment-preview-metric"><strong id="previewSkillCount">${csvValues(p.skills).length}</strong><span>skills identified</span></div><div class="progress"><i id="previewCompletionBar" style="width:${profileCompletion(p)}%"></i></div><p id="previewCompletionText" class="muted">${profileCompletion(p)}% profile inputs completed</p><div id="previewSkillChips" class="row">${csvValues(p.skills).slice(0,6).map(x=>`<span class="tag">${esc(x)}</span>`).join("")||`<span class="muted">Your skills will appear here as you type.</span>`}</div></div></div><div class="card form assessment-form"><div class="section-title assessment-title"><div><span class="eyebrow">SKILL ASSESSMENT</span><h2>Tell us about yourself</h2></div><span class="tag">${state.profile?"Profile update":"New profile"}</span></div><div class="field"><label for="tech">Technical proficiency</label><select id="tech" onchange="updateAssessmentPreview()">${option(35,"Beginner — building foundations",tech)}${option(60,"Developing — can complete guided tasks",tech)}${option(78,"Intermediate — can build independently",tech)}${option(92,"Advanced — can solve complex problems",tech)}</select></div><div class="field"><label for="soft">Communication & teamwork</label><select id="soft" onchange="updateAssessmentPreview()">${option(35,"Developing",soft)}${option(60,"Comfortable in familiar situations",soft)}${option(78,"Confident in most situations",soft)}${option(92,"Strong collaborator / communicator",soft)}</select></div><div class="field"><label for="skills">Skills you currently have <span class="muted">(comma-separated)</span></label><input id="skills" value="${esc(csvValues(p.skills).join(", "))}" oninput="updateAssessmentPreview()" placeholder="Python, NumPy, Pandas, SQL"></div><div class="field"><label for="strengths">Your strengths</label><input id="strengths" value="${esc(csvValues(p.strengths).join(", "))}" oninput="updateAssessmentPreview()" placeholder="Problem solving, Python, teamwork"></div><div class="field"><label for="gaps">Skills you want to improve</label><input id="gaps" value="${esc(csvValues(p.gaps).join(", "))}" oninput="updateAssessmentPreview()" placeholder="Machine Learning, SQL, communication"></div><div class="field"><label for="interests">Career interests / target roles</label><input id="interests" value="${esc(csvValues(p.interests).join(", "))}" oninput="updateAssessmentPreview()" placeholder="AI/ML, Data Science, Software Engineering"></div><div class="assessment-note"><span>ⓘ</span><p>Be honest about your current skills. Recommendations improve when your profile reflects what you can do today, not only what you want to learn.</p></div><button class="primary big" id="assessmentSubmit" onclick="saveAssessment()">Save profile & find my best matches →</button><p class="muted assessment-footnote">Your profile, recommendations and skill-gap plan are linked to your account.</p></div></div>`}
function updateAssessmentPreview(){const p={technical_score:Number($("tech")?.value||0),soft_score:Number($("soft")?.value||0),skills:csvValues($("skills")?.value),strengths:csvValues($("strengths")?.value),gaps:csvValues($("gaps")?.value),interests:csvValues($("interests")?.value)};const count=$("previewSkillCount"),bar=$("previewCompletionBar"),txt=$("previewCompletionText"),chips=$("previewSkillChips");if(count)count.textContent=p.skills.length;if(bar)bar.style.width=profileCompletion(p)+"%";if(txt)txt.textContent=profileCompletion(p)+"% profile inputs completed";if(chips)chips.innerHTML=p.skills.slice(0,6).map(x=>`<span class="tag">${esc(x)}</span>`).join("")||`<span class="muted">Your current skills will appear here.</span>`}
async function saveAssessment(){const btn=$("assessmentSubmit");const data={technical_score:Number($("tech").value),soft_score:Number($("soft").value),skills:csvValues($("skills").value),strengths:csvValues($("strengths").value),gaps:csvValues($("gaps").value),interests:csvValues($("interests").value)};if(!data.skills.length)return toast("Add at least one current skill so we can match opportunities");if(!data.interests.length)return toast("Add at least one career interest or target role");if(btn){btn.disabled=true;btn.textContent="Building your profile…"}try{state.profile=await apiPut("/skill-profiles",data);await loadBackendData();if(!state.backendOnline)throw new Error("Profile saved, but recommendations could not refresh. Please reopen Skill Assessment and try again.");toast("Profile saved — your best matches and skill gaps are ready");await go("Skill Profile")}catch(e){toast(e.message||"Could not save your profile")}finally{if(btn&&btn.isConnected){btn.disabled=false;btn.textContent="Save profile & find my best matches →"}}}
function profile(){const p=state.profile||{technical_score:0,soft_score:0,skills:[],strengths:[],gaps:[],interests:[]};const skills=csvValues(p.skills),strengths=csvValues(p.strengths),gaps=csvValues(p.gaps),interests=csvValues(p.interests),top=state.recommendations.slice(0,3),priority=(state.skillGaps?.priority_gaps||[]).slice(0,3);return `<div class="profile-hero"><div><span class="eyebrow">YOUR SKILLBRIDGE PROFILE</span><h2>${esc(state.user?.name||"Your")} career snapshot</h2><p class="muted">A live view of your current strengths, opportunity fit and next skills to build.</p><div class="row">${interests.map(x=>`<span class="tag">${esc(x)}</span>`).join("")||`<span class="tag">Add a career interest</span>`}</div></div><div class="profile-completion"><strong>${profileCompletion(p)}%</strong><span>profile completeness</span><div class="progress"><i style="width:${profileCompletion(p)}%"></i></div><button class="btn-sm" onclick="go('Skill Assessment')">Edit assessment ↗</button></div></div><div class="grid grid4 profile-stats">${stat("Technical proficiency",Math.round(p.technical_score||0)+"%","Self-assessed")}${stat("Communication & teamwork",Math.round(p.soft_score||0)+"%","Self-assessed")}${stat("Current skills",skills.length,"Skills you listed")}${stat("Growth areas",Math.max(gaps.length,priority.length),"Skills to improve")}</div><div class="cards2 profile-panels"><div class="card"><div class="section-title"><h3>Your strengths</h3><span class="tag">Keep building</span></div><div class="chip-list">${strengths.map(x=>`<span class="tag">${esc(x)}</span>`).join("")||`<p class="muted">Add your strengths in Skill Assessment to personalize your profile.</p>`}</div></div><div class="card"><div class="section-title"><h3>Current skill set</h3><span class="tag">${skills.length} skills</span></div><div class="chip-list">${skills.map(x=>`<span class="tag">${esc(x)}</span>`).join("")||`<p class="muted">Your current skills will appear here.</p>`}</div></div></div><div class="section-title"><div><span class="eyebrow">YOUR NEXT OPPORTUNITY</span><h2>Best opportunities for you</h2><p class="muted">Ranked using skill coverage, related skills and your self-assessed strengths.</p></div><button class="btn-sm primary" onclick="go('Recommendations')">Explore all matches →</button></div><div class="grid">${top.map((o,i)=>opCard({...o,is_recommended:true,rank:i+1})).join("")||empty("Complete your assessment to unlock personalized opportunities.")}</div><div class="section-title"><div><span class="eyebrow">YOUR GROWTH PLAN</span><h2>Priority skill gaps</h2><p class="muted">Skills that appear in current SkillBridge opportunity requirements but are not in your profile.</p></div><button class="btn-sm primary" onclick="go('Skill Gaps')">View skill-gap plan →</button></div><div class="grid">${priority.map((x,i)=>`<div class="card gap-card"><div class="gap-card-top"><span class="tag">Priority ${i+1}</span><span class="muted">${x.market_demand} opportunity listing${x.market_demand===1?"":"s"}</span></div><h3>${esc(x.skill)}</h3><div class="progress"><i style="width:${x.priority}%"></i></div><p class="muted">${x.priority>=70?"High-impact learning target":x.priority>=50?"Useful next skill":"Worth exploring"} based on current demand.</p></div>`).join("")||empty(gaps.length?"Your self-identified growth areas are saved. More market-based gaps appear as relevant opportunities are available.":"Complete your assessment to discover skill gaps.")}</div><div class="profile-next-step card"><div><span class="eyebrow">RECOMMENDED NEXT STEP</span><h3>${top[0]?`Explore ${esc(top[0].title)}`:"Complete your skill assessment"}</h3><p class="muted">${top[0]?`Your top current match is ${top[0].match||0}%. Review the required skills and use your gap plan to improve fit.`:"Add your current skills and target role to generate recommendations."}</p></div><button class="primary" onclick="go('${top.length?"Recommendations":"Skill Assessment"}')">${top.length?"Open recommendations →":"Start assessment →"}</button></div>`}
async function recommendations(){
 if(!state.profile)return empty("Complete your skill assessment to see personalized recommendations.")+`<button class="btn-sm primary" onclick="go('Skill Assessment')">Start assessment</button>`;
 const rows=state.recommendations||[];
 let activity=[];
 try{state.notifications=await apiGet("/notifications");activity=state.notifications.filter(n=>["application","status"].includes(String(n.type||"").toLowerCase())||/application|selected|shortlist|review|interview|rejected|tracked/i.test((n.title||"")+" "+(n.message||""))).slice(0,5)}catch{}
 const appRows=(state.applications||[]).slice(0,4);
 return `<div class="recommendation-hero"><div><span class="eyebrow">PERSONALIZED FOR YOUR PROFILE</span><h2>Your best-fit opportunities</h2><p class="muted">Ranked against your current skills, proficiency and career interests. Each match shows what you already know and what to learn next.</p></div><div class="recommendation-summary"><strong>${rows.length}</strong><span>matches ranked</span><span class="tag">${state.localRanking?"Local fallback ranking":state.backendOnline?"Profile connected":"Some results unavailable"}</span></div></div><div class="filter-bar"><input id="recommendationSearch" placeholder="Search by role, company or skill" oninput="filterRecommendations()"><select id="recommendationSort" onchange="filterRecommendations()"><option value="match">Best overall fit</option><option value="coverage">Highest skill coverage</option><option value="gaps">Fewest missing skills</option></select><button class="btn-sm" onclick="refreshStudentActivity()">Refresh ↻</button></div><p id="recommendationCount" class="muted">${rows.length} opportunities ranked for you</p><div id="recommendationResults" class="grid">${rows.map((o,i)=>opCard({...o,is_recommended:true,rank:i+1})).join("")||empty("No opportunities are available yet. Try refreshing, or open Live Market and Opportunities.")}</div><div class="section-title"><div><span class="eyebrow">APPLICATION TRACKER</span><h2>What happened to my applications?</h2><p class="muted">See whether each application is awaiting review, in progress, selected, or not selected.</p></div><button class="btn-sm primary" onclick="go('Applications')">View all applications →</button></div><div class="grid">${appRows.map(a=>{const o=a.opportunity||{},m=statusMeta(a);return `<div class="card status-card"><span class="application-status ${m.tone}">${esc(m.label)}</span><h3>${esc(o.title||"Opportunity")}</h3><p class="muted">${esc(o.provider||"Employer")} · ${a.created_at?new Date(a.created_at).toLocaleDateString():"Date unavailable"}</p><p class="muted">${esc(m.detail)}</p>${a.source_category==="live_external"&&externalUrl(o.url)?`<a class="btn-sm primary" target="_blank" rel="noopener" href="${externalUrl(o.url)}">Finish application ↗</a>`:""} </div>`}).join("")||empty("Your application updates will appear here after you apply or track an opportunity.")}</div><div class="section-title"><div><span class="eyebrow">RECENT UPDATES</span><h2>Application notifications</h2><p class="muted">Employer decisions and application activity linked to your account.</p></div><button class="btn-sm" onclick="go('Notifications')">All notifications →</button></div><div class="grid">${activity.map(n=>`<div class="card"><span class="tag">${esc(n.type||"Update")}</span><h3>${esc(n.title)}</h3><p>${esc(n.message)}</p><span class="muted">${n.date?new Date(n.date).toLocaleString():"Recent"}</span></div>`).join("")||empty("No application updates yet. When an employer reviews or changes your application status, the update will appear here.")}</div>`;
}
function filterRecommendations(){const q=($("recommendationSearch")?.value||"").toLowerCase().trim(),sort=$("recommendationSort")?.value||"match";let rows=(state.recommendations||[]).filter(o=>[o.title,o.provider,o.company,o.location,skillList(o.skills).join(" "),csvValues(o.missing_skills).join(" ")].join(" ").toLowerCase().includes(q));rows.sort((a,b)=>sort==="coverage"?Number(b.skill_coverage||0)-Number(a.skill_coverage||0):sort==="gaps"?csvValues(a.missing_skills).length-csvValues(b.missing_skills).length:Number(b.match||0)-Number(a.match||0));$("recommendationCount").textContent=rows.length+" matching opportunities";$("recommendationResults").innerHTML=rows.map((o,i)=>opCard({...o,is_recommended:true,rank:i+1})).join("")||empty("No recommendations match that search.")}
async function opportunities(){
 let d;
 try{d=await apiGet("/opportunities/all")}catch(e){return empty(e.message)}
 const items=(d||[]).map(normalize);state.opportunities=items;
 return `<div class="section-title"><div><h2>Opportunity marketplace</h2><p class="muted" id="marketCount">${items.length} opportunities · search by role, skill, type or location</p></div></div>
 <div class="filter-bar"><input id="marketQ" placeholder="Search role, company or skill"><select id="marketType"><option value="">All types</option><option>Internship</option><option>Project</option><option>Job</option><option>Apprenticeship</option><option>Training</option></select><input id="marketSkills" placeholder="Skills: Python, SQL"><input id="marketLocation" placeholder="Location"><button class="btn-sm primary" onclick="filterMarketplace()">Filter</button></div>
 <div id="marketResults" class="grid">${items.map(opCard).join("")||empty("No opportunities found.")}</div>`
}
async function filterMarketplace(){
 const q=(document.getElementById("marketQ")?.value||"").toLowerCase().trim();
 const type=(document.getElementById("marketType")?.value||"").toLowerCase();
 const skills=(document.getElementById("marketSkills")?.value||"").toLowerCase().split(",").map(x=>x.trim()).filter(Boolean);
 const location=(document.getElementById("marketLocation")?.value||"").toLowerCase().trim();
 try{
  const rows=state.opportunities;
  const filtered=(rows||[]).map(normalize).filter(o=>{
   const hay=[o.title,o.provider,o.location,skillList(o.skills).join(" ")].join(" ").toLowerCase();
   return (!q||hay.includes(q))&&(!type||String(o.type).toLowerCase()===type)&&(!location||String(o.location).toLowerCase().includes(location))&&(!skills.length||skills.every(k=>hay.includes(k)));
  });
  document.getElementById("marketCount").textContent=filtered.length+" matching opportunities";
  document.getElementById("marketResults").innerHTML=filtered.map(opCard).join("")||empty("No opportunities match those filters.");
 }catch(e){toast(e.message)}
}
function statusMeta(a){
 const raw=String(a.status||"Submitted"),external=a.source_category==="live_external";
 if(external)return {label:raw==="Tracked"?"Tracked · finish on employer site":raw,detail:"SkillBridge tracks this opportunity; the employer controls the actual application and selection status.",tone:"status-pending"};
 const map={"Submitted":["Submitted · awaiting review","Your application was submitted and is waiting for the employer."],"Under Review":["In progress · under review","The employer is reviewing your application."],"Shortlisted":["Shortlisted","The employer has shortlisted your application."],"Interview":["Interview stage","The employer has moved your application to interview."],"Selected":["Selected","The employer marked your application as selected."],"Rejected":["Not selected","The employer marked this application as not selected."]};
 const v=map[raw]||[raw,"Latest status reported by the employer."];return {label:v[0],detail:v[1],tone:raw==="Selected"?"status-success":raw==="Rejected"?"status-rejected":"status-pending"};
}
function applications(){
 const rows=(state.applications||[]).map(a=>{const o=a.opportunity||{},external=a.source_category==="live_external",m=statusMeta(a),next=external&&externalUrl(o.url)?'<a class="btn-sm primary" target="_blank" rel="noopener" href="'+externalUrl(o.url)+'">Finish application ↗</a>':"";return '<tr><td><b>'+esc(o.title||"Opportunity")+'</b><br><span class="muted">'+esc(o.provider)+' · '+esc(o.location)+'</span></td><td>'+(external?"Live external":a.source_category==="demo"?"Demo":"SkillBridge industry")+'</td><td><span class="application-status '+m.tone+'">'+esc(m.label)+'</span><br><span class="muted status-detail">'+esc(m.detail)+'</span></td><td>'+(a.created_at?new Date(a.created_at).toLocaleDateString():"—")+'</td><td>'+next+'</td></tr>';}).join("");
 const counts=(state.applications||[]).reduce((acc,a)=>{const m=statusMeta(a);const k=m.label.startsWith("Selected")?"Selected":m.label.startsWith("Not selected")?"Not selected":m.label.startsWith("Tracked")?"Tracked externally":m.label.startsWith("Shortlisted")||m.label.startsWith("Interview")||m.label.startsWith("In progress")?"In progress":"Awaiting review";acc[k]=(acc[k]||0)+1;return acc},{});
 return '<div class="section-title"><div><h2>My Applications</h2><p class="muted">Follow every application from submission to employer decision.</p></div><button class="btn-sm" onclick="refreshStudentActivity()">Refresh status ↻</button></div><div class="grid grid4">'+stat("Total applications",(state.applications||[]).length,"Tracked") + stat("In progress",counts["In progress"]||0,"Review / interview") + stat("Selected",counts.Selected||0,"Employer-confirmed") + stat("Not selected",counts["Not selected"]||0,"Employer-confirmed")+'</div><div class="card"><table class="table"><tr><th>Opportunity</th><th>Source</th><th>Current status</th><th>Applied</th><th>Next step</th></tr>'+(rows||'<tr><td colspan="5">No applications yet. Open Recommendations to find a match.</td></tr>')+'</table></div><p class="muted">Selection status is only shown when reported by the employer. For external listings, use the employer site to complete the application and check its decision there.</p>';
}
async function refreshStudentActivity(){try{await loadBackendData();if(state.backendOnline)toast("Applications and recommendations refreshed");await render()}catch(e){toast(e.message||"Could not refresh application status")}}
async function skillGap(){try{state.skillGaps=await apiGet("/skill-gaps")}catch(e){return empty(e.message)}const d=state.skillGaps||{},priority=d.priority_gaps||[],learningItems=d.recommended_learning||[];return `<div class="recommendation-hero"><div><span class="eyebrow">YOUR SKILL DEVELOPMENT PLAN</span><h2>Close the gap. Improve your match.</h2><p class="muted">We compare your current skills with skills requested in available SkillBridge opportunities.</p></div><button class="btn-sm" onclick="go('Skill Assessment')">Update my profile ↗</button></div><div class="grid grid4">${stat("Current skills",(d.current_skills||[]).length,"In your profile")}${stat("Priority gaps",priority.length,"Market-demand signals")}${stat("Learning options",learningItems.length,"Matched to gaps")}${stat("Profile fit",state.recommendations[0]?Number(state.recommendations[0].match||0)+"%":"—","Top opportunity")}</div><div class="section-title"><div><h2>Priority skills to build</h2><p class="muted">Priority reflects how often a skill appears in currently available SkillBridge opportunities.</p></div></div><div class="grid">${priority.map((x,i)=>`<div class="card gap-card"><div class="gap-card-top"><span class="tag">Priority ${i+1}</span><span class="muted">${x.market_demand} listing${x.market_demand===1?"":"s"}</span></div><h3>${esc(x.skill)}</h3><div class="progress"><i style="width:${x.priority}%"></i></div><p class="muted">${x.priority>=70?"High priority":x.priority>=50?"Medium priority":"Explore when relevant"} · Priority score ${x.priority}/100</p><button class="btn-sm" data-skill="${esc(x.skill)}" onclick="showSkillMatches(this.dataset.skill)">Find opportunities using this skill →</button></div>`).join("")||empty("No market-based skill gaps found yet. Add career interests and check again when more opportunities are available.")}</div><div class="section-title"><div><h2>Learning matched to your gaps</h2><p class="muted">Choose a learning item connected to one or more priority skills.</p></div><button class="btn-sm" onclick="go('Learning')">Open Learning Hub →</button></div><div class="grid">${learningItems.map(x=>`<div class="card"><span class="tag">${esc(x.kind||"Learning")}</span><h3>${esc(x.title)}</h3><p class="muted">${esc(x.provider)}</p><div class="chip-list">${(x.target_gaps||[]).map(g=>`<span class="tag">${esc(g)}</span>`).join("")}</div><button class="btn-sm primary" onclick="enroll(${x.id})">Add to my learning →</button></div>`).join("")||empty("No learning items are currently tagged to these gaps. Your priority skills are still shown above.")}</div>`}
async function learning(){const items=await apiGet("/learning");return `<div class="section-title"><h2>Learning Hub</h2></div><div class="grid">${items.map(x=>`<div class="card"><span class="tag">${esc(x.kind)}</span><h3>${esc(x.title)}</h3><p class="muted">${esc(x.provider)} · ${esc(x.skills.join(" · "))}</p><button class="btn-sm primary" onclick="enroll(${x.id})" ${state.enrollments.some(e=>e.item?.id===x.id)?"disabled":""}>${state.enrollments.some(e=>e.item?.id===x.id)?"Enrolled":"Enroll"}</button></div>`).join("")}</div><div class="section-title"><h2>My learning</h2></div><div class="grid">${state.enrollments.map(x=>`<div class="card"><b>${esc(x.item?.title||"Program")}</b><div class="progress"><i style="width:${x.progress}%"></i></div><span class="muted">${x.progress}% · ${x.status}</span><label>Progress <input aria-label="Progress percent" id="progress-${x.id}" type="number" min="0" max="100" value="${x.progress}"></label><button class="btn-sm" onclick="updateProgress(${x.id})">Save progress</button></div>`).join("")||empty("No enrollments yet.")}</div>`}
async function enroll(id){try{await apiPost("/learning/"+id+"/enroll",{});toast("Enrolled");await loadBackendData();go("Learning")}catch(e){toast(e.message)}}
async function portfolio(){return `<div class="section-title"><h2>Digital Portfolio</h2><button class="btn-sm primary" onclick="addPortfolio()">+ Add project</button></div><div class="grid">${state.portfolio.map(x=>`<div class="card"><span class="tag">${esc(x.kind)}</span><h3>${esc(x.title)}</h3><p class="muted">${esc(x.description)}</p><div class="row">${x.skills.map(s=>`<span class="tag">${esc(s)}</span>`).join("")}</div></div>`).join("")||empty("Showcase projects, internships, certifications and achievements.")}</div>`}
async function addPortfolio(){const title=prompt("Project / achievement title");if(!title)return;try{await apiPost("/portfolio",{title,kind:"Project",description:prompt("Short description")||"",skills:state.profile?.skills||[]});toast("Portfolio item added");await loadBackendData();go("Portfolio")}catch(e){toast(e.message)}}
async function collaboration(){
  const items=await apiGet("/collaborations?role_name="+encodeURIComponent(state.role));
  return '<div class="section-title"><h2>Collaboration Hub</h2></div>'+collabCards(items);
}
function postOpportunity(){return `<div class="card form"><h2>Post an opportunity</h2><div class="field"><label>Title</label><input id="otitle" placeholder="AI/ML Internship"></div><div class="field"><label>Type</label><select id="otype"><option>Internship</option><option>Project</option><option>Apprenticeship</option><option>Job</option><option>Training</option></select></div><div class="field"><label>Required skills</label><input id="oskills" placeholder="Python, SQL, Machine Learning"></div><div class="field"><label>Location</label><input id="oloc" value="Flexible"></div><div class="field"><label>Description</label><textarea id="odesc"></textarea></div><button class="primary" onclick="createOpportunity()">Publish Opportunity</button></div>`}
async function createOpportunity(){if(!$("otitle").value.trim()||!csvValues($("oskills").value).length)return toast("Enter a title and at least one skill");try{await apiPost("/opportunities",{title:$("otitle").value,type:$("otype").value,provider:state.user.organization||state.user.name,location:$("oloc").value,skills:$("oskills").value.split(",").map(x=>x.trim()).filter(Boolean),description:$("odesc").value});toast("Opportunity published");await loadBackendData();go("Opportunities")}catch(e){toast(e.message)}}
async function candidates(){
 const mine=state.opportunities.filter(x=>Number(x.owner_id)===Number(state.user?.id));
 if(!mine.length)return empty("Publish an opportunity first. Each published opportunity gets its own candidate and selection list.");
 const selectedId=Number(window.selectedOpportunityId||mine[0].id);
 const o=mine.find(x=>x.id===selectedId)||mine[0];
 window.selectedOpportunityId=o.id;
 try{
  const [candidates,apps]=await Promise.all([apiGet("/candidates/"+o.id),apiGet("/opportunities/"+o.id+"/applications")]);
  return `<div class="section-title"><div><h2>Candidate & Selection Pipeline</h2><p class="muted">Each opportunity has an independent candidate and selection list.</p></div></div>
  <div class="filter-bar"><select id="candidateOpportunity" onchange="window.selectedOpportunityId=Number(this.value);render()">${mine.map(x=>`<option value="${x.id}" ${x.id===o.id?"selected":""}>${esc(x.title)}</option>`).join("")}</select></div>
  <div class="card"><h3>${esc(o.title)}</h3><p class="muted">${esc(o.provider)} · ${esc(o.location)} · ${esc(o.skills)}</p></div>
  <div class="section-title"><h2>Applicants</h2><span class="muted">${apps.length} submitted</span></div>
  <div class="card"><table class="table"><tr><th>Student</th><th>Match</th><th>Status</th><th>Selection</th></tr>${apps.map(a=>`<tr><td><b>${esc(a.student?.name||"Student")}</b><br><span class="muted">${esc(a.student?.email||"")}</span></td><td class="match">${a.match?.match??0}%</td><td class="status">${esc(a.status)}</td><td><select onchange="updateApplicationStatus(${a.id},this.value)"><option disabled ${a.status==="Submitted"?"selected":""}>Submitted</option><option ${a.status==="Under Review"?"selected":""}>Under Review</option><option ${a.status==="Shortlisted"?"selected":""}>Shortlisted</option><option ${a.status==="Interview"?"selected":""}>Interview</option><option ${a.status==="Selected"?"selected":""}>Selected</option><option ${a.status==="Rejected"?"selected":""}>Rejected</option></select></td></tr>`).join("")||"<tr><td colspan='4'>No applications yet.</td></tr>"}</table></div>
  <div class="section-title"><h2>Potential candidates</h2><span class="muted">Ranked for this opportunity only</span></div>
  <div class="card"><table class="table"><tr><th>Student</th><th>Match</th><th>Coverage</th><th>Matched skills</th><th>Gaps</th></tr>${candidates.map(x=>`<tr><td>${esc(x.student)}</td><td class="match">${x.match}%</td><td>${x.skill_coverage}%</td><td>${esc(x.matched_skills.join(" · ")||"—")}</td><td>${esc(x.missing_skills.join(" · ")||"None")}</td></tr>`).join("")||"<tr><td colspan='5'>No student profiles available yet.</td></tr>"}</table></div>`;
 }catch(e){return empty(e.message)}
}
async function updateApplicationStatus(id,status){
 try{await apiPatch("/applications/"+id+"/status?status="+encodeURIComponent(status),{});toast("Selection status updated");render()}catch(e){toast(e.message)}
}
function faculty(){return `<div class="grid">${["Industry Internships","FDP & Training","Research Collaboration","Mentorship"].map(x=>`<div class="card"><span class="tag">Academician</span><h3>${esc(x)}</h3><p class="muted">Industry-aligned programs for faculty and researchers.</p></div>`).join("")}</div>`}
async function analytics(){const a=state.analytics||await apiGet("/analytics");return `<div class="grid grid4">${stat("Students",a.students,"Registered")}${stat("Profiles",a.profiles,a.profile_completion+"% coverage")}${stat("Applications",a.applications,"Tracked")}${stat("Selected",a.selected,"Outcomes")}</div><div class="cards2"><div class="card"><h3>Skill supply</h3><p class="muted">${a.top_student_skills.map(x=>esc(x[0])+" — "+x[1]).join(" · ")}</p></div><div class="card"><h3>Industry demand</h3><p class="muted">${a.industry_demand.map(x=>esc(x[0])+" — "+x[1]).join(" · ")}</p></div></div>`}
function placements(){return `<div class="card"><h2>Internships & Placements</h2><p class="muted">Track participation and outcomes through institution analytics.</p><button class="primary" onclick="go('Reports')">View reports →</button></div>`}
async function reports(){const r=await apiGet("/institution/reports");return `<div class="card"><h2>Institution report</h2><p class="muted">Generated ${new Date(r.generated_at).toLocaleString()}</p><pre>${esc(JSON.stringify(r.metrics,null,2))}</pre></div>`}
function empty(x){return `<div class="empty"><h2>SkillBridge</h2><p>${esc(x)}</p></div>`}
const pages={"Notifications":notifications,"Live Market":()=>window.renderLiveMarket?window.renderLiveMarket():empty("Loading market data…"),"Skill Assessment":assessment,"Skill Profile":profile,Recommendations:recommendations,Opportunities:opportunities,Applications:applications,Learning:learning,Portfolio:portfolio,"Collaboration Hub":collaboration,"Post Opportunity":postOpportunity,Candidates:candidates,"Faculty Opportunities":faculty,Research:collaboration,Training:collaboration,Mentorship:collaboration,"Training Programs":collaboration,"Skill Gaps":skillGap,"Skill Gap Analytics":analytics,"Internships & Placements":placements,Reports:reports};
setInterval(()=>{if(state.user&&state.page==="Live Market"&&window.renderLiveMarket)render()},300000);window.addEventListener("DOMContentLoaded",()=>{const form=$("authForm");if(form)form.addEventListener("submit",submitAuth);boot();});