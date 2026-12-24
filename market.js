// Cards and drawers share the same identifiers. Closing a dialog never re-renders the list.
function jobById(id){
 return [...state.recommendations,...(state.live||[]),...state.opportunities,...state.applications.map(a=>a.opportunity)]
   .find(o=>o&&String(o.id)===String(id));
}
function detailButton(job,label="View details",primary=false){
 return `<button class="${primary?"primary":""}" data-act="details" data-id="${esc(job.id)}">${esc(label)} →</button>`;
}
function tracked(job){return state.applications.some(a=>String(a.opportunity?.id)===String(job.id))}
function externalLink(o){
 if(!/^https?:\/\//i.test(o.url||""))return "";
 return `<a class="button primary" href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">Finish on employer site ↗</a>`;
}
function sourceName(o){
 return o.source_category==="live_external"?"External · "+o.source:o.source_category==="demo"?"Demo listing":o.type||"Opportunity";
}
function cards(rows){
 return `<div class="grid">${rows.map(o=>`<article class="card listing">
   <div class="between"><span class="eyebrow">${esc(sourceName(o))}</span>${state.profile&&o.match!=null?`<strong class="match">${pct(o.match)}%</strong>`:""}</div>
   <h3>${esc(o.title)}</h3><p>${esc(o.provider||o.company)} · ${esc(o.location)}</p>
   <div class="chips">${chips(o.skills.slice(0,4))}</div>
   ${detailButton(o,tracked(o)?"View application":'View details')}</article>`).join("")||empty("No opportunities available.")}</div>`;
}
function openJob(o){
 const external=!!o.market_job_id;
 const match=state.role==="Student"&&!!state.profile;
 const owner=o.owner_id===state.user.id;
 const missing=o.missing_skills||[];
 const applied=tracked(o);
 const action=state.role==="Industry"?(owner?`<button class="primary" data-act="pipeline" data-id="${o.id}">View candidates →</button>`:""):
   applied?(external?externalLink(o):link("Applications","View application",true)):
   `<button class="primary" data-act="apply" data-id="${esc(o.id)}">${external?"Track opportunity":"Apply"}</button>`;
 showSheet(o.title,`<span class="eyebrow">${esc(sourceName(o))}</span>
   <h3>${esc(o.provider||o.company)} · ${esc(o.location)}</h3>
   <p class="brief">${esc((o.description||"No brief provided.").replace(/<[^>]*>/g," "))}</p>
   <h3>Required skills</h3><div class="chips">${chips(o.skills)||"No skills listed"}</div>
   ${match?`${o.match!=null?matchChart(o):""}<h3>Matched skills</h3><div class="chips">${chips(o.matched_skills||o.skills.filter(x=>state.profile.skills.some(y=>y.toLowerCase()===x.toLowerCase())),"have")||"No matches yet"}</div>
   ${missing.length?`<h3>Skills to build</h3><div class="chips">${chips(missing,"gap")}</div>${practice(missing[0])}`:""}`:""}
   ${external?"<p>Tracking saves this role here. Submit your application separately on the employer site.</p>":""}
   <div class="sheet-actions">${action}</div>`);
}
Object.assign(actions,{
 details:b=>openJob(jobById(b.dataset.id)),
 async apply(b){
   const o=jobById(b.dataset.id);
   const user=state.user;
   if(!o||tracked(o))return;
   const external=!!o.market_job_id;
   const saved=await apiPost("/applications",external?{market_job_id:o.market_job_id}:{opportunity_id:o.id});
   if(user!==state.user)return;
   state.applications.unshift(saved);
   document.querySelectorAll('[data-act="details"]').forEach(x=>{if(x.dataset.id===b.dataset.id)x.textContent="View application →"});
   if(b.isConnected){
     if(external)b.parentNode.innerHTML=externalLink(o)||link("Applications");
     else $("sheet").close();
   }
   toast(external?"Tracked. Finish on the employer site.":"Application submitted");
 },
 pipeline(b){state.jobId=Number(b.dataset.id);return go("Candidates")}
});
function catalog(rows,label){
 const canMatch=state.role==="Student";
 const pills=["All",...(canMatch?["90%+ Match"]:[]),"Internships","Live Projects","Jobs","Apprenticeships","Training"];
 return `<form data-catalog class="filters" onsubmit="return false">
   <div class="search"><input type="search" id="marketQ" aria-label="Search opportunities" placeholder="Search roles, companies, locations or skills…">
   <select aria-label="Sort opportunities" id="sort">${canMatch?'<option value="match">Best match</option><option value="coverage">Skill coverage</option><option value="missing">Fewest gaps</option>':""}<option value="default">Original order</option><option value="title">Job title</option></select></div>
   <div class="pills">${pills.map((p,i)=>`<button type="button" data-filter="${p}" aria-pressed="${!i}">${p}</button>`).join("")}</div>
   <details><summary>More filters</summary><div class="pair"><label>Location<input id="marketLocation" placeholder="Remote"></label><label>Skills<input id="marketSkills" placeholder="Python, Git"></label></div></details>
   <div class="between"><span id="marketCount" role="status"></span><button type="reset">Reset filters</button></div>
   <script type="application/json">${JSON.stringify(rows.map(o=>o.id)).replaceAll("<","\\u003c")}</script>
   </form><div id="marketResults" aria-label="${esc(label)}"></div>`;
}
function initCatalog(form){
 const items=JSON.parse(form.querySelector("script").textContent).map(jobById).filter(Boolean);
 let filter="All",limit=12;
 const buttons=[...form.querySelectorAll("[data-filter]")];
 function filterResults(){
   const terms=$("marketQ").value.trim().toLowerCase().split(/\s+/);
   const skills=csvValues($("marketSkills").value.toLowerCase());
   const location=$("marketLocation").value.trim().toLowerCase();
   const rows=items.filter(o=>{
     const text=[o.title,o.provider,o.company,o.type,o.location,...o.skills].join(" ").toLowerCase();
     const type=o.type||"";
     const kind={"All":true,"90%+ Match":state.profile&&o.match>=90,"Internships":/intern/i.test(type+" "+o.title),
       "Live Projects":/project/i.test(type+" "+o.title),"Jobs":/job/i.test(type),"Apprenticeships":/apprentice/i.test(type),"Training":type==="Training"};
     return kind[filter]&&terms.every(t=>text.includes(t))&&String(o.location).toLowerCase().includes(location)&&skills.every(s=>text.includes(s));
   });
   const sorter={match:(a,b)=>b.match-a.match,coverage:(a,b)=>b.skill_coverage-a.skill_coverage,
     missing:(a,b)=>(a.missing_skills?.length||0)-(b.missing_skills?.length||0),title:(a,b)=>a.title.localeCompare(b.title)}[$("sort").value];
   if(sorter)rows.sort(sorter);
   buttons.forEach(btn=>btn.setAttribute("aria-pressed",String(btn.dataset.filter===filter)));
   $("marketCount").textContent=rows.length+" "+(rows.length===1?"result":"results");
   $("marketResults").innerHTML=rows.length?cards(rows.slice(0,limit))+
     (rows.length>limit?'<button id="more">Show more ↓</button>':""):
     empty(!state.profile&&filter==="90%+ Match"?"Complete an assessment to see personalized matches.":"No matches. Try a different skill or location.",'<button id="resetMarket" class="primary">Reset filters</button>');
   if($("more"))$("more").onclick=()=>{limit+=12;filterResults()};
   if($("resetMarket"))$("resetMarket").onclick=()=>form.reset();
 }
 buttons.forEach(btn=>btn.onclick=()=>{filter=btn.dataset.filter;limit=12;filterResults()});
 form.oninput=()=>{limit=12;filterResults()};
 form.onreset=()=>{limit=12;filter="All";queueMicrotask(()=>{filterResults();$("marketQ").focus()})};
 filterResults();
}
async function marketplace(){
 await loadBackendData();
 const rec=state.page==="Recommendations";
 const items=rec?state.recommendations:state.opportunities;
 const first=rec&&state.profile&&items[0];
 const selected=first?`<article class="card feature split"><div><span class="eyebrow">Best match</span><h2>${esc(first.title)}</h2><div class="chips">${chips(first.matched_skills,"have")}${chips(first.missing_skills,"gap")}</div>${detailButton(first,"View match",true)}</div><div>${matchChart(first)}</div></article>`:"";
 const note=state.role==="Student"&&!state.profile?empty("Complete your assessment for personalized results.",link("Skill Assessment","Add skills",true)):"";
 return note+selected+section(rec?"Recommended roles":"Browse opportunities",'<button data-act="retry">Refresh</button>')+
 catalog(items,"Opportunities")+(rec?section("Recent applications",link("Applications","All applications"))+applicationTable(state.applications.slice(0,4))+
 section("Recent updates",link("Notifications"))+state.notifications.slice(0,4).map(n=>`<p>${esc(n.message)}</p>`).join(""):"");
}
async function liveMarket(){
 const q=state.profile?.skills.slice(0,3).join(" ")||"software engineer";
 const user=state.user;
 const result=await apiGet("/market/jobs?q="+encodeURIComponent(q)+"&location=India&limit=20");
 if(user!==state.user)return "";
 state.live=result.jobs;
 return section("External listings",'<button data-act="retry">Refresh</button>')+
    (result.jobs.length?`<p>${result.source==="Adzuna"?'<a href="https://www.adzuna.co.in" target="_blank" rel="noopener">Jobs by Adzuna</a>':esc(result.source)} · Updated ${esc(when(result.fetched_at))}</p>`+catalog(result.jobs,"Live market"):
    empty(demoToken()?"The demo stays offline from external job feeds. Explore the sample roles instead.":"No external listings available for your profile.",link("Opportunities","See opportunities")));
}
function applicationTable(rows){
 return table(["Opportunity","Status","Submitted","Next step"],rows.map(a=>[
  ' <b>'+esc(a.opportunity.title)+'</b><br>'+esc(a.opportunity.provider),
  `<span class="chip ${a.status==="Selected"?"have":a.status==="Rejected"?"gap":""}">${esc(a.status)}</span>`,esc(when(a.created_at)),
  a.source_category==="live_external"?externalLink(a.opportunity):detailButton(a.opportunity)
 ]));
}
async function applications(){
 const user=state.user;
 const list=await apiGet("/applications/me");
 if(user===state.user)state.applications=list;
 const count=names=>list.filter(x=>names.includes(x.status)).length;
 return metrics([["Applications",list.length,"All tracked roles","Applications"],["In progress",count(["Under Review","Shortlisted","Interview"]),"Employer review","Reviews"],
   ["Selected",count(["Selected"]),"Offers","Recommendations"],["Not selected",count(["Rejected"]),"Closed decisions","Reports"]])+
   section("Application history",'<button data-act="retry">Refresh status</button>')+applicationTable(list);
}
function postOpportunity(){
 return `<form class="card form" id="jobForm"><h2>Publish a brief</h2>
 <label>Title<input name="title" required maxlength="200" pattern=".*\\S.*"></label>
 <div class="pair"><label>Type<select name="type"><option>Internship</option><option>Project</option><option>Job</option><option>Apprenticeship</option><option>Training</option></select></label>
 <label>Location<input name="location" required maxlength="120" placeholder="Remote"></label></div>
 <label>Required skills<input name="skills" required placeholder="Python, SQL, REST"></label>
 <label>Project brief<textarea name="description" required placeholder="Describe the problem, deliverables and review process."></textarea></label>
 <button class="primary">Publish opportunity</button></form>`;
}
forms.jobForm=async form=>{
 const data=Object.fromEntries(new FormData(form));
 const skills=csvValues(data.skills);
 if(!skills.length)throw Error("Add at least one skill.");
 const job=await apiPost("/opportunities",{...data,skills,provider:state.user.organization||state.user.name});
 if(form.isConnected){state.jobId=job.id;toast("Opportunity published");await go("Candidates")}
};
async function candidates(){
 const user=state.user;
 const mine=(await apiGet("/opportunities/all")).filter(o=>o.owner_id===user.id);
 if(!mine.length)return empty("Post an opportunity to discover candidates.",link("Post Opportunity","Publish a brief",true));
 const job=mine.find(o=>o.id===state.jobId)||
   mine.find(o=>state.metrics?.pipeline?.some(row=>row.id===o.id&&row.applicants))||mine[0];
 const [pool,apps,reviews]=await Promise.all([apiGet("/candidates/"+job.id),apiGet("/opportunities/"+job.id+"/applications"),portalGet("/reviews")]);
 if(state.user!==user||state.page!=="Candidates")return "";
 state.pipeline={job,pool,apps,reviews};
 const statuses=["Under Review","Shortlisted","Interview","Selected","Rejected"];
 const candidateButton=(id,name)=>`<button class="text" data-act="candidate" data-id="${id}">${esc(name)} →</button>`;
 return `<label>Opportunity<select id="candidateOpportunity">${mine.map(x=>`<option value="${x.id}" ${job.id===x.id?"selected":""}>${esc(x.title)}</option>`).join("")}</select></label>`+
   section("Applicants",'<button data-act="retry">Refresh</button>')+
   table(["Student","Match","Current status","Update status"],apps.map(a=>[
     candidateButton(a.student.id,a.student.name),a.match?a.match.match+"%":"—",esc(a.status),
     `<select data-status="${a.id}" aria-label="Status for ${esc(a.student.name)}"><option value="">Choose status</option>${statuses.map(v=>`<option ${v===a.status?"selected":""}>${v}</option>`).join("")}</select>`]))+
   section("Potential candidates")+`<div class="grid">${pool.map(c=>`<article class="card listing"><div class="between"><span class="eyebrow">Candidate</span><strong class="match">${pct(c.match)}%</strong></div><h3>${esc(c.student)}</h3>
   ${bar("Skill coverage",c.skill_coverage,c.skill_coverage+"%")}<div class="chips">${chips(c.matched_skills,"have")}${chips(c.missing_skills,"gap")}</div>${candidateButton(c.student_id,"View candidate")}</article>`).join("")||empty("No assessed candidates yet.")}</div>`;
}
$("content").addEventListener("change",async e=>{
 const el=e.target;
 if(el.id==="candidateOpportunity"){state.jobId=Number(el.value);return render()}
 if(!el.dataset.status||!el.value)return;
 el.disabled=true;
 try{
   await apiPatch("/applications/"+el.dataset.status+"/status?status="+encodeURIComponent(el.value),{});
   if(el.isConnected){el.closest("tr").cells[2].textContent=el.value;toast("Selection status updated")}
 }catch(error){el.value=el.closest("tr").cells[2].textContent;toast(error.message)}
 finally{el.disabled=false}
});
actions.candidate=b=>{
 const {job,pool,apps,reviews}=state.pipeline,id=Number(b.dataset.id);
 const c=pool.find(x=>x.student_id===id),a=apps.find(x=>x.student.id===id);
 const thread=reviews?.find(x=>x.partner_id===id&&x.opportunity_id===job.id);
 showSheet(c?.student||a.student.name,`<span class="eyebrow">${esc(a?.status||"Potential candidate")}</span><h3>${esc(job.title)}</h3><p>${esc(job.description)}</p>
   <h3>Required skills</h3>${chips(job.skills)}
   ${c?`${matchChart(c)}<h3>Matched skills</h3>${chips(c.matched_skills,"have")||"—"}<h3>Missing skills</h3>${chips(c.missing_skills,"gap")||"None"}`:"<p>Assessment pending.</p>"}
   ${!reviews?reviewNotice():thread?threadButton(thread.id):`<form id="requestForm" data-student="${id}" data-job="${job.id}"><label>Test walkthrough request<textarea name="body" required maxlength="1500">Please walk me through one of your tests for ${esc(job.title)}.</textarea></label><button class="primary">Request review →</button></form>`}`);
};
Object.assign(pages,{Recommendations:marketplace,Opportunities:marketplace,Applications:applications,"Live Market":liveMarket,"Post Opportunity":postOpportunity,Candidates:candidates});
setInterval(()=>{if(state.user&&state.page==="Live Market"&&!$("sheet").open&&!document.hidden&&!$("marketQ")?.value)render()},300000);
