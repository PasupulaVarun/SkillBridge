/* SkillBridge Phase 2 — interactive dashboards, match visualization and responsive UX. */
const sbEsc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const sbClamp = (value,min=0,max=100) => Math.max(min,Math.min(max,Number(value)||0));
const sbPct = value => Math.round(sbClamp(value));
const sbUrl = value => { try { const u=new URL(String(value||"")); return ["https:","http:"].includes(u.protocol)?u.href:""; } catch { return ""; } };
const sbOriginalRender = render;
const sbOriginalGo = go;
let sbRenderSequence = 0;
let sbToastTimer = null;

function sbSkeleton(){
  return '<div class="sb-skeleton-grid">'+Array.from({length:4},()=>'<div class="sb-skeleton-card"><i></i><b></b><span></span></div>').join("")+'</div><div class="sb-skeleton-wide"><i></i><b></b><span></span><span></span></div>';
}
function sbScoreRing(score,size="large"){
  const n=sbPct(score),circ=289;
  return '<div class="sb-score-ring '+size+'" role="img" aria-label="Match score '+n+' percent"><svg viewBox="0 0 110 110" aria-hidden="true"><circle class="sb-ring-track" cx="55" cy="55" r="46"></circle><circle class="sb-ring-value" cx="55" cy="55" r="46" style="stroke-dasharray:'+circ+';stroke-dashoffset:'+(circ-(circ*n/100))+'"></circle></svg><div class="sb-ring-label"><strong>'+n+'<small>%</small></strong><span>match score</span></div></div>';
}
function sbBreakdown(breakdown){
  if(!breakdown || !Object.keys(breakdown).length) return '<p class="muted sb-empty-note">Detailed score components are not available for this match yet.</p>';
  const config=[["skill_coverage","Skill coverage",55],["semantic_similarity","Related skills",20],["technical","Technical proficiency",15],["soft_skills","Communication",10],["career_interest","Career interests",15]];
  return '<div class="sb-breakdown-list">'+config.filter(([key])=>breakdown[key]!==undefined).map(([key,label,max])=>{
    const value=Math.max(0,Number(breakdown[key])||0),width=sbClamp(value/max*100);
    return '<div class="sb-breakdown-row"><div><span>'+label+'</span><b>'+value.toFixed(value%1?1:0)+' / '+max+' pts</b></div><div class="sb-track"><i style="width:'+width+'%"></i></div></div>';
  }).join("")+'</div><p class="sb-chart-caption">Weighted contributions to the overall match score.</p>';
}
function sbPriorityChart(gaps,limit=5){
  const rows=(gaps||[]).slice(0,limit);
  if(!rows.length) return '<div class="sb-chart-empty"><span>✓</span><b>No priority gaps detected</b><p class="muted">Add skills and career interests to keep this analysis useful.</p></div>';
  return '<div class="sb-priority-chart">'+rows.map((g,i)=>{
    const priority=sbPct(g.priority),demand=Math.max(0,Number(g.market_demand)||0);
    return '<div class="sb-priority-row"><div class="sb-priority-meta"><b>'+sbEsc(g.skill)+'</b><span>'+demand+' market listings · '+priority+'/100 priority</span></div><div class="sb-track"><i style="width:'+priority+'%"></i></div></div>';
  }).join("")+'</div><p class="sb-chart-caption">Priority is calculated from listing demand and your stated growth areas. It is not a course-completion percentage.</p>';
}
function sbLearningProgress(items){
  const rows=(items||[]).filter(x=>x&&x.item).slice(0,4);
  if(!rows.length) return '<div class="sb-chart-empty"><span>↗</span><b>Your learning progress will appear here</b><p class="muted">Enroll in a learning item to track completion.</p></div>';
  return '<div class="sb-learning-list">'+rows.map(x=>{
    const pct=sbPct(x.progress);
    return '<div class="sb-learning-row"><div><b>'+sbEsc(x.item.title||"Learning item")+'</b><span>'+pct+'% completed · '+sbEsc(x.status||"In Progress")+'</span></div><div class="sb-track"><i style="width:'+pct+'%"></i></div></div>';
  }).join("")+'</div>';
}
function sbDemandChart(entries,label){
  const rows=(entries||[]).slice(0,6);
  if(!rows.length) return '<div class="sb-chart-empty"><span>↗</span><b>Not enough data yet</b><p class="muted">This chart will populate as profiles and opportunities are added.</p></div>';
  const max=Math.max(1,...rows.map(x=>Number(x[1])||0));
  return '<div class="sb-demand-chart">'+rows.map(x=>{
    const value=Math.max(0,Number(x[1])||0),width=value/max*100;
    return '<div class="sb-demand-row"><div><b>'+sbEsc(x[0])+'</b><span>'+value+' '+label+'</span></div><div class="sb-track"><i style="width:'+width+'%"></i></div></div>';
  }).join("")+'</div>';
}
function sbStat(title,value,sub){
  const match=String(value??"").match(/^(\d+(?:\.\d+)?)(.*)$/),num=match?Number(match[1]):null,suffix=match?match[2]:"";
  return '<article class="card sb-stat sb-reveal"><span class="muted">'+sbEsc(title)+'</span><div class="metric"'+(num!==null?' data-count="'+num+'" data-suffix="'+sbEsc(suffix)+'"':'')+'>'+sbEsc(value)+'</div><span class="muted">'+sbEsc(sub)+'</span></article>';
}
function sbMatchPanel(best){
  if(!best) return '<section class="card sb-panel sb-match-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">CAREER MATCH</span><h2>Your match score</h2></div></div><div class="sb-chart-empty"><span>◎</span><b>Complete your skill assessment</b><p class="muted">Your match score appears after SkillBridge has your current skills and career interests.</p><button class="btn-sm primary" onclick="go(\'Skill Assessment\')">Start assessment →</button></div></section>';
  return '<section class="card sb-panel sb-match-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">CAREER MATCH</span><h2>Your strongest opportunity</h2><p class="muted">'+sbEsc(best.title||"Best-fit opportunity")+'</p></div><span class="tag">Top ranked</span></div><div class="sb-match-layout">'+sbScoreRing(best.match)+ '<div class="sb-match-details"><div class="sb-match-verdict">'+(Number(best.match)>=80?"Excellent alignment":Number(best.match)>=65?"Strong potential":Number(best.match)>=45?"Developing match":"Growth opportunity")+'</div><p class="muted">Based on your current profile and the requirements of this opportunity.</p>'+sbBreakdown(best.score_breakdown)+'</div></div><button class="btn-sm" onclick="go(\'Recommendations\')">Explore all matches →</button></section>';
}
function sbRecommendationCard(o,index){
  const skills=skillList(o.skills),matched=csvValues(o.matched_skills),missing=csvValues(o.missing_skills);
  const external=o.source_category==="live_external",isBest=index===0;
  const tracked=(state.applications||[]).some(a=>String(a.opportunity?.market_job_id||"")===String(o.market_job_id||"")&&a.source_category==="live_external");
  const action=external?(tracked?'<button class="btn-sm" disabled>Tracked ✓</button>':'<button class="btn-sm primary" onclick="trackMarketJob('+Number(o.market_job_id||0)+')">Track & Apply →</button>'):'<button class="btn-sm primary" onclick="apply('+Number(o.id||0)+')">'+(o.applied?"Applied ✓":"View / Apply")+'</button>';
  const breakdown=o.score_breakdown?'<details class="sb-card-breakdown"><summary>How this score was calculated</summary>'+sbBreakdown(o.score_breakdown)+'</details>':"";
  return '<article class="card sb-recommendation-card sb-reveal '+(isBest?'sb-best-recommendation':'')+'">'+(isBest?'<div class="sb-best-label">✦ BEST MATCH FOR YOU</div>':"")+'<div class="sb-rec-top"><div class="sb-rec-title"><div class="sb-rec-badges">'+(o.source_category?sourceBadge(o):'<span class="tag">SkillBridge opportunity</span>')+'<span class="tag">'+sbEsc(o.type||"Opportunity")+'</span></div><h3>'+sbEsc(o.title||"Untitled opportunity")+'</h3><p class="muted">'+sbEsc(o.provider||o.company||"SkillBridge")+' · '+sbEsc(o.location||"Flexible")+'</p></div>'+sbScoreRing(o.match,"small")+'</div><div class="sb-rec-skills">'+skills.slice(0,7).map(x=>'<span class="tag">'+sbEsc(x)+'</span>').join("")+'</div><div class="sb-rec-metrics"><div><span>Skill coverage</span><b>'+sbPct(o.skill_coverage)+'%</b></div><div><span>Overall match</span><b>'+sbPct(o.match)+'%</b></div></div><div class="sb-track sb-rec-track"><i style="width:'+sbPct(o.match)+'%"></i></div><div class="sb-rec-skill-grid"><div><b><span class="sb-skill-dot matched"></span>Skills you have</b><p>'+sbEsc(matched.join(" · ")||"No direct matches yet")+'</p></div><div><b><span class="sb-skill-dot missing"></span>Skills to build</b><p>'+sbEsc(missing.join(" · ")||"No listed gaps — review the full requirements")+'</p></div></div>'+breakdown+'<div class="sb-rec-footer"><span class="match">'+sbPct(o.match)+'% match</span>'+action+'</div></article>';
}
const sbOriginalOpCard=opCard;
opCard = function(o){
  const recommended=Boolean(o.is_recommended),rank=Number(o.rank||0);
  if(recommended) return sbRecommendationCard(o,rank?rank-1:0);
  return sbOriginalOpCard(o);
};

studentDash = function(){
  const profile=state.profile||{},best=(state.recommendations||[])[0],gaps=state.skillGaps?.priority_gaps||[];
  const complete=profileCompletion(profile),skills=csvValues(profile.skills);
  return '<div class="sb-welcome sb-reveal"><div><span class="eyebrow">YOUR CAREER WORKSPACE</span><h2>Welcome back, '+sbEsc((state.user?.name||"there").split(" ")[0])+'</h2><p class="muted">Your skills, opportunities and next learning steps — connected in one place.</p></div><button class="btn-sm" onclick="go(\'Skill Assessment\')">Update skill profile ↗</button></div><div class="grid grid4 sb-kpis">'+sbStat("Profile completeness",complete+"%","Based on your saved profile") +sbStat("Best match",best?sbPct(best.match)+"%":"—","Top ranked opportunity")+sbStat("Applications",state.applications.length,"Tracked applications")+sbStat("Learning paths",state.enrollments.length,"Enrolled programs")+'</div><div class="sb-dashboard-main">'+sbMatchPanel(best)+'<section class="card sb-panel sb-gap-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">SKILL DEVELOPMENT</span><h2>Priority skill gaps</h2><p class="muted">Skills that can improve your fit with current opportunities.</p></div><button class="btn-sm" onclick="go(\'Skill Profile\')">View profile ↗</button></div>'+sbPriorityChart(gaps,5)+'</section></div><div class="sb-dashboard-lower"><section class="card sb-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">LEARNING ACTIVITY</span><h2>Progress you have made</h2></div><button class="btn-sm" onclick="go(\'Learning\')">Learning hub →</button></div>'+sbLearningProgress(state.enrollments)+'</section><section class="card sb-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">YOUR SKILLS</span><h2>Current skill set</h2></div><span class="tag">'+skills.length+' skills</span></div><div class="sb-skill-cloud">'+(skills.slice(0,12).map(x=>'<span class="tag">'+sbEsc(x)+'</span>').join("")||'<p class="muted">Add your skills in Skill Assessment to personalize your dashboard.</p>')+'</div><div class="sb-profile-strength"><span>Technical proficiency</span><b>'+sbPct(profile.technical_score)+'%</b><div class="sb-track"><i style="width:'+sbPct(profile.technical_score)+'%"></i></div><span>Communication & teamwork</span><b>'+sbPct(profile.soft_score)+'%</b><div class="sb-track"><i style="width:'+sbPct(profile.soft_score)+'%"></i></div></div></section></div><div class="section-title sb-section-title"><div><span class="eyebrow">HAND-PICKED FOR YOUR PROFILE</span><h2>Recommended opportunities</h2></div><button class="btn-sm primary" onclick="go(\'Recommendations\')">View all recommendations →</button></div><div class="grid sb-recommendations-grid">'+(state.recommendations||[]).slice(0,3).map((o,i)=>sbRecommendationCard(o,i)).join("")+'</div>';
};

industryDash = async function(){
  const owned=(state.opportunities||[]).filter(o=>Number(o.owner_id)===Number(state.user?.id));
  let applications=[];
  try{applications=(await Promise.all(owned.slice(0,12).map(o=>apiGet("/opportunities/"+o.id+"/applications").catch(()=>[])))).flat();}catch{}
  const counts=applications.reduce((a,x)=>{const k=String(x.status||"Pending");a[k]=(a[k]||0)+1;return a;},{});
  const active=owned.filter(o=>String(o.status||"").toLowerCase()!=="closed").length;
  return '<div class="sb-welcome sb-reveal"><div><span class="eyebrow">INDUSTRY WORKSPACE</span><h2>Talent pipeline overview</h2><p class="muted">Track your published opportunities and review student applications.</p></div><button class="btn-sm primary" onclick="go(\'Post Opportunity\')">+ Post opportunity</button></div><div class="grid grid4 sb-kpis">'+sbStat("Your opportunities",owned.length,"Published by your account")+sbStat("Active listings",active,"Currently open")+sbStat("Applications received",applications.length,"Across your listings")+sbStat("Shortlisted",counts.Shortlisted||0,"Employer-reviewed candidates")+'</div><div class="sb-dashboard-lower"><section class="card sb-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">APPLICATION PIPELINE</span><h2>Candidate progress</h2></div><button class="btn-sm" onclick="go(\'Candidates\')">Find candidates →</button></div>'+sbDemandChart(Object.entries(counts).sort((a,b)=>b[1]-a[1]),"applications")+'</section><section class="card sb-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">YOUR LISTINGS</span><h2>Recent opportunities</h2></div></div>'+(owned.slice(0,5).map(o=>'<div class="sb-listing-row"><div><b>'+sbEsc(o.title)+'</b><span>'+sbEsc(o.type)+' · '+sbEsc(o.location)+'</span></div><span class="tag">'+sbEsc(o.status||"Published")+'</span></div>').join("")||'<div class="sb-chart-empty"><b>No opportunities posted yet</b><p class="muted">Publish your first opportunity to start receiving matched candidates.</p><button class="btn-sm primary" onclick="go(\'Post Opportunity\')">Post opportunity →</button></div>')+'</section></div>';
};

academicDash = async function(){
  let items=[];
  try{items=await apiGet("/collaborations?role_name=Academician");}catch{}
  state.collaborations=items||[];
  const active=state.collaborations.filter(x=>String(x.status||"").toLowerCase()!=="closed").length;
  const kinds=state.collaborations.reduce((a,x)=>{const k=x.kind||"Program";a[k]=(a[k]||0)+1;return a;},{});
  return '<div class="sb-welcome sb-reveal"><div><span class="eyebrow">ACADEMICIAN WORKSPACE</span><h2>Academia × Industry</h2><p class="muted">Discover research, training and mentorship opportunities connected to industry.</p></div><button class="btn-sm" onclick="go(\'Collaboration Hub\')">Open collaboration hub →</button></div><div class="grid grid4 sb-kpis">'+sbStat("Available programs",items.length,"Connected opportunities")+sbStat("Active programs",active,"Current status")+sbStat("Program categories",Object.keys(kinds).length,"Research, training and more")+sbStat("Student-facing",items.filter(x=>["Student","All"].includes(x.target_role)).length,"Programs open to students")+'</div><div class="sb-dashboard-lower"><section class="card sb-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">PROGRAM MIX</span><h2>Available program types</h2></div></div>'+sbDemandChart(Object.entries(kinds).sort((a,b)=>b[1]-a[1]),"programs")+'</section><section class="card sb-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">RECENT PROGRAMS</span><h2>Explore opportunities</h2></div></div>'+(items.slice(0,5).map(x=>'<div class="sb-listing-row"><div><b>'+sbEsc(x.title)+'</b><span>'+sbEsc(x.kind)+' · '+sbEsc(x.provider)+'</span></div><span class="tag">'+sbEsc(x.status||"Available")+'</span></div>').join("")||'<div class="sb-chart-empty"><b>No programs available yet</b><p class="muted">New collaborations will appear here when published.</p></div>')+'</section></div>';
};

institutionDash = function(){
  const a=state.analytics||{},supply=a.top_student_skills||[],demand=a.industry_demand||[];
  return '<div class="sb-welcome sb-reveal"><div><span class="eyebrow">INSTITUTION WORKSPACE</span><h2>Institution skill intelligence</h2><p class="muted">Compare student skill supply with industry demand using connected platform data.</p></div><button class="btn-sm" onclick="go(\'Reports\')">View institution report →</button></div><div class="grid grid4 sb-kpis">'+sbStat("Students",a.students??"—","Registered accounts")+sbStat("Profiles",a.profiles??"—",(a.profile_completion!==undefined?sbPct(a.profile_completion)+"%":"—")+" coverage")+sbStat("Applications",a.applications??"—","Tracked applications")+sbStat("Selected",a.selected??"—","Employer-confirmed outcomes")+'</div><div class="sb-dashboard-lower"><section class="card sb-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">STUDENT CAPABILITY</span><h2>Top skills in student profiles</h2></div></div>'+sbDemandChart(supply,"student profiles")+'</section><section class="card sb-panel sb-reveal"><div class="sb-panel-heading"><div><span class="eyebrow">INDUSTRY SIGNAL</span><h2>Most requested skills</h2></div></div>'+sbDemandChart(demand,"opportunity listings")+'</section></div><div class="sb-insight-strip"><b>What to do next</b><span>Use the demand chart to identify curriculum areas where student skill coverage may need attention.</span></div>';
};

pages["Skill Gap Analytics"] = async function(){
  if(state.role==="Institution"){
    const a=state.analytics||{};
    return '<div class="sb-welcome"><div><span class="eyebrow">INSTITUTION INTELLIGENCE</span><h2>Skill supply vs industry demand</h2><p class="muted">Counts are drawn from student profiles and active opportunity requirements.</p></div></div><div class="sb-dashboard-lower"><section class="card sb-panel"><h2>Student skill supply</h2>'+sbDemandChart(a.top_student_skills||[],"student profiles")+'</section><section class="card sb-panel"><h2>Industry skill demand</h2>'+sbDemandChart(a.industry_demand||[],"opportunity listings")+'</section></div><div class="sb-insight-strip"><b>Interpretation</b><span>Compare the two lists to find skills that industry requests frequently but appear less often in student profiles. Counts are not normalized percentages.</span></div>';
  }
  let d=state.skillGaps;
  if(!d){try{d=await apiGet("/skill-gaps");state.skillGaps=d;}catch(e){return empty(e.message);}}
  const gaps=d.priority_gaps||[];
  return '<div class="sb-welcome"><div><span class="eyebrow">YOUR SKILL DEVELOPMENT PLAN</span><h2>Turn skill gaps into a learning plan</h2><p class="muted">Market demand and your self-reported growth areas guide these priorities.</p></div><button class="btn-sm" onclick="go(\'Skill Assessment\')">Update profile ↗</button></div><div class="sb-dashboard-lower"><section class="card sb-panel"><h2>Priority gap chart</h2>'+sbPriorityChart(gaps,10)+'</section><section class="card sb-panel"><h2>Learning completion</h2>'+sbLearningProgress(state.enrollments)+'</section></div><div class="section-title"><h2>Learning connected to your gaps</h2><button class="btn-sm" onclick="go(\'Learning\')">Learning hub →</button></div><div class="grid">'+(d.recommended_learning||[]).map(x=>'<article class="card sb-recommendation-card"><span class="tag">'+sbEsc(x.kind||"Learning")+'</span><h3>'+sbEsc(x.title)+'</h3><p class="muted">'+sbEsc(x.provider)+'</p><div class="sb-skill-cloud">'+(x.target_gaps||[]).map(g=>'<span class="tag">'+sbEsc(g)+'</span>').join("")+'</div><button class="btn-sm primary" onclick="enroll('+Number(x.id)+')">Add to my learning →</button></article>').join("")||empty("No learning items are currently tagged to these gaps.")+'</div>';
};

const sbBaseRecommendations=pages.Recommendations;
pages.Recommendations=async function(){
  const html=await sbBaseRecommendations();
  const best=(state.recommendations||[])[0];
  const widget=best?'<section class="card sb-panel sb-recommendation-overview"><div class="sb-panel-heading"><div><span class="eyebrow">MATCH INTELLIGENCE</span><h2>Why this role fits</h2><p class="muted">'+sbEsc(best.title||"Top match")+'</p></div>'+sbScoreRing(best.match,"small")+'</div>'+sbBreakdown(best.score_breakdown)+'</section>':"";
  return html.replace('<div class="filter-bar">',widget+'<div class="filter-bar">');
};

render = async function(){
  const seq=++sbRenderSequence,content=$("content");
  if(!content||!state.role)return sbOriginalRender();
  $("pageEyebrow").textContent=roleData[state.role]||"SKILLBRIDGE";
  $("pageTitle").textContent=state.page||"Dashboard";
  content.setAttribute("aria-busy","true");
  content.innerHTML=sbSkeleton();
  try{
    const fn=pages[state.page]||dashboard;
    const html=await fn();
    if(seq!==sbRenderSequence)return;
    content.innerHTML=html;
    content.removeAttribute("aria-busy");
    sbAnimateContent(content);
    sbUpdateNotificationBadge();
  }catch(error){
    if(seq!==sbRenderSequence)return;
    console.error("SkillBridge page render failed:",error);
    content.innerHTML='<div class="sb-error-card"><b>This section could not load.</b><p>'+sbEsc(error?.message||"Please try again.")+'</p><button class="btn-sm primary" onclick="render()">Retry ↻</button></div>';
    content.removeAttribute("aria-busy");
  }
};
go = async function(page){
  sbCloseMobileNav();
  return sbOriginalGo(page);
};

function sbAnimateContent(root){
  const reduced=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.querySelectorAll(".sb-reveal").forEach((el,i)=>{
    el.style.setProperty("--sb-delay",Math.min(i*55,330)+"ms");
    el.classList.add("sb-enter");
  });
  if(reduced){
    root.querySelectorAll(".sb-reveal").forEach(el=>el.classList.add("sb-visible"));
  }else if("IntersectionObserver" in window){
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add("sb-visible");observer.unobserve(entry.target);}
    }),{threshold:.08});
    root.querySelectorAll(".sb-enter").forEach(el=>observer.observe(el));
  }else root.querySelectorAll(".sb-enter").forEach(el=>el.classList.add("sb-visible"));
  root.querySelectorAll("[data-count]").forEach(el=>{
    const target=Number(el.dataset.count),suffix=el.dataset.suffix||"";
    if(!Number.isFinite(target)||reduced){el.textContent=target+suffix;return;}
    const start=performance.now(),duration=650;
    const tick=now=>{const p=Math.min(1,(now-start)/duration),eased=1-Math.pow(1-p,3);el.textContent=(Number.isInteger(target)?Math.round(target*eased):(target*eased).toFixed(1))+suffix;if(p<1)requestAnimationFrame(tick);};
    requestAnimationFrame(tick);
  });
}

function sbCloseMobileNav(){
  const sidebar=document.querySelector(".sidebar"),backdrop=document.querySelector(".sb-sidebar-backdrop");
  sidebar?.classList.remove("open");backdrop?.classList.remove("visible");document.body.classList.remove("sb-nav-open");
}
function sbEnsureMobileNav(){
  if(!document.querySelector(".sb-sidebar-backdrop")){
    const el=document.createElement("button");el.type="button";el.className="sb-sidebar-backdrop";el.setAttribute("aria-label","Close navigation menu");el.addEventListener("click",sbCloseMobileNav);document.body.appendChild(el);
  }
}
function sbToast(message){
  const el=$("toast");if(!el)return;
  const msg=String(message||"");
  const tone=/fail|error|cannot|invalid|not found|unable/i.test(msg)?"error":/success|saved|submitted|enrolled|updated|created|selected|tracked/i.test(msg)?"success":"info";
  el.textContent=msg;el.classList.remove("sb-toast-success","sb-toast-error","sb-toast-info");
  el.classList.add("sb-toast-"+tone,"show");el.setAttribute("role","status");el.setAttribute("aria-live","polite");
  if(sbToastTimer)clearTimeout(sbToastTimer);
  sbToastTimer=setTimeout(()=>el.classList.remove("show"),3000);
}
toast=sbToast;

document.addEventListener("click",event=>{
  if(event.target.closest(".mobile-menu")){
    sbEnsureMobileNav();
    setTimeout(()=>{
      const open=document.querySelector(".sidebar")?.classList.contains("open");
      document.querySelector(".sb-sidebar-backdrop")?.classList.toggle("visible",Boolean(open));
      document.body.classList.toggle("sb-nav-open",Boolean(open));
    },0);
  }
  if(event.target.closest("#sideNav button"))sbCloseMobileNav();
});
document.addEventListener("keydown",event=>{if(event.key==="Escape")sbCloseMobileNav();});
window.addEventListener("resize",()=>{if(window.innerWidth>900)sbCloseMobileNav();});

async function sbRunWithButton(button,label,action){
  if(!button)return action();
  if(button.disabled)return;
  const original=button.textContent;
  button.disabled=true;button.setAttribute("aria-busy","true");button.textContent=label;
  try{return await action();}
  finally{if(button.isConnected){button.disabled=false;button.removeAttribute("aria-busy");button.textContent=original;}}
}
const sbOriginalApply=apply;
apply=async function(id){return sbRunWithButton(document.activeElement?.closest("button"),"Submitting…",()=>sbOriginalApply(id));};
const sbOriginalTrackMarketJob=trackMarketJob;
trackMarketJob=async function(id){return sbRunWithButton(document.activeElement?.closest("button"),"Adding…",()=>sbOriginalTrackMarketJob(id));};
const sbOriginalEnroll=enroll;
enroll=async function(id){return sbRunWithButton(document.activeElement?.closest("button"),"Enrolling…",()=>sbOriginalEnroll(id));};
const sbOriginalSaveAssessment=saveAssessment;
saveAssessment=async function(){return sbRunWithButton($("assessmentSubmit"),"Saving profile…",()=>sbOriginalSaveAssessment());};

/* Persistent unread counts and live notification refresh for every portal. */
const sbOriginalLoadBackendData=loadBackendData;
loadBackendData=async function(){
  await sbOriginalLoadBackendData();
  if(state.role!=="Student"){
    try{state.notifications=await apiGet("/notifications");}catch{state.notifications=[];}
  }
};
function sbUpdateNotificationBadge(){
  const button=Array.from(document.querySelectorAll("#sideNav button")).find(x=>x.textContent.trim().startsWith("Notifications"));
  if(!button)return;
  button.querySelector(".sb-nav-count")?.remove();
  const unread=(state.notifications||[]).filter(n=>!n.is_read).length;
  if(unread){const badge=document.createElement("span");badge.className="sb-nav-count";badge.textContent=unread>99?"99+":String(unread);button.appendChild(badge);}
}
const sbOriginalStartNotificationStream=startNotificationStream;
startNotificationStream=function(){
  if(notificationSource)notificationSource.close();
  if(!state.user)return;
  notificationSource=new EventSource(window.SKILLBRIDGE_API+"/notifications/stream",{withCredentials:true});
  notificationSource.addEventListener("notification",event=>{
    try{
      const item=JSON.parse(event.data);
      state.notifications=state.notifications||[];
      if(!state.notifications.some(n=>String(n.id)===String(item.id)))state.notifications.unshift(item);
      state.notifications=state.notifications.slice(0,50);
      sbUpdateNotificationBadge();
      toast((item.title||"New notification")+(item.message?": "+item.message:""));
      if(state.page==="Notifications")render();
    }catch(error){console.warn("Could not process notification event:",error);}
  });
  notificationSource.onerror=()=>{
    if(notificationSource){notificationSource.close();notificationSource=null;}
    setTimeout(()=>{if(state.user)startNotificationStream();},10000);
  };
};
