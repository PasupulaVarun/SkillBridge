// Role dashboards, exports, class briefs and two-person review threads.
const exportsByRole={
 Academician:m=>[["Student","Brief","Review status","Last activity"],...m.reviews.map(x=>[x.partner,x.subject,x.status,x.date])],
 Industry:m=>[["Opportunity","90%+ candidates","Applications","Walkthroughs","Shortlisted"],...m.pipeline.map(x=>[x.title,x.high,x.applicants,x.requests,x.shortlisted])],
 Institution:m=>[["Cohort","Students","Profiles","Readiness (%)","Top gap","Partners","Planned workshops","Applications","Selected"],
  [m.cohort,m.students,m.profiles,m.readiness,m.top_gap,m.partners,m.workshops,m.applications,m.selected],[],
  ["Skill","Listings","Profiles with skill","Profiles missing skill"],...m.gaps.map(x=>[x.skill,x.demand,x.have,x.missing])]
};
function exportButton(){
 const name={Institution:"Export Cohort CSV",Industry:"Export pipeline CSV",Academician:"Export reviews CSV"}[state.role];
 return `<button data-act="csv">${name} ↓</button>`;
}
function csvCell(value){
 let str=String(value??"");
 if(typeof value==="string"&&/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(str))str="'"+str;
 return '"'+str.replaceAll('"','""')+'"';
}
actions.csv=()=>{
 const data=exportsByRole[state.role](state.metrics).map(row=>row.map(csvCell).join(",")).join("\r\n");
 const a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob(["\uFEFF",data],{type:"text/csv;charset=utf-8"}));
 a.download="SkillBridge-"+state.role+"-"+new Date().toISOString().slice(0,10)+".csv";
 a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
function roleDashboard(){
 const m=state.metrics;
 if(!m){
   if(state.role==="Institution")return platformSummary();
   const links=state.role==="Industry"?link("Candidates")+link("Post Opportunity"):link("Collaboration Hub");
   return empty("Personal metrics will be available after the API update.",links);
 }
 if(state.role==="Academician"){
   const kpi=metrics([["Active class briefs",m.briefs,"Published by you","Portfolio"],["Students mentored",m.mentored,"At least one reply","people"],
    ["Avg. cohort skill gain",m.gain==null?"—":(m.gain>0?"+":"")+m.gain+" pts","Technical score since request","Skill Gaps"],
    ["Pending code reviews",m.pending,"Awaiting your reply","Reviews"]]);
   return kpi+`<article class="card feature">${section("Mentoring",'<button class="primary" data-act="publish">+ New class brief</button>')}
   <p>Publish a brief for students. Review their work and leave feedback in a private conversation.</p>
   ${["Pending","In review","Completed"].map((s,i)=>{
     const n=m.reviews.filter(r=>r.status===s).length;
     return bar(s,n*100/(m.reviews.length||1),n+" reviews",["#f6b454","#9790ff","#10b981"][i]);
   }).join("")}</article>`+section("Code reviews",exportButton())+reviewTable(m.reviews);
 }
 if(state.role==="Industry"){
   const kpi=metrics([["Live opportunities",m.jobs,"Your open roles","Opportunities"],["90%+ matched candidates",m.high,"Unique candidates","people"],
     ["Test walkthroughs requested",m.requests,"Across open roles","Reviews"],["Shortlisted",m.shortlisted,"Applications","Recommendations"]]);
   return kpi+section("Hiring pipeline",'<div class="actions">'+exportButton()+link("Post Opportunity","Post opportunity",true)+'</div>')+
     (m.jobs?`<article class="card">${m.pipeline.slice(0,5).map(x=>bar(x.title,x.shortlisted*100/(x.applicants||1),x.shortlisted+" of "+x.applicants+" shortlisted")).join("")}</article>`+
       table(["Opportunity","Applicants","90%+ matches","Walkthroughs","Shortlisted"],m.pipeline.map(x=>[
       `<button class="text" data-act="pipeline" data-id="${x.id}">${esc(x.title)} →</button>`,x.applicants,x.high,x.requests,x.shortlisted])):
       empty("Publish your first opportunity to start matching students.",link("Post Opportunity")));
 }
 return institution(m);
}
async function platformSummary(data){
 const totals=data||await apiGet("/analytics");
 return section("Platform totals")+metrics([
   ["Students",totals.students,"All institutions","people"],
   ["Skill profiles",totals.profiles,"All institutions","Skill Profile"],
   ["Applications",totals.applications,"All institutions","Applications"],
   ["Selected",totals.selected,"All institutions","Recommendations"]
 ])+empty("Cohort reports will be available after the API update.",'<button data-act="retry">Refresh</button>');
}
function institution(m){
 const kpi=metrics([["Cohort readiness",m.readiness===null?"—":m.readiness+"%",m.profiles+" profiles · "+m.students+" students","Skill Gaps"],
   ["Top skill gap",m.top_gap,"Weighted by demand","Skill Assessment"],["Industry partners",m.partners,"Employers receiving applications","people"],["Workshops planned",m.workshops,"Open faculty workshops","Learning"]]);
 const desc=`<p>${esc(m.cohort)} · Readiness is the share of assessed students with a 90% match to at least one open employer role. Sample listings are excluded.</p>`;
 const activity=section("Placement outcomes")+`<article class="card">${bar("Selected",100*m.selected/(m.applications||1),m.selected+" of "+m.applications+" applications")}${bar("Profiles completed",100*m.profiles/(m.students||1),m.profiles+" of "+m.students,"#9790ff")}</article>`;
 const gaps=section("Skill gap report",exportButton())+desc+(m.gaps.length?`<article class="card"><h3>Missing skills by student count</h3>${m.gaps.slice(0,5).map(g=>bar(g.skill,g.missing*100/(m.profiles||1),g.missing+" of "+m.profiles,"#f6b454")).join("")}</article>`+
    table(["Skill","Open listings","Profiles with skill","Profiles missing skill"],m.gaps.map(x=>[esc(x.skill),x.demand,x.have,x.missing])):
    empty("The gap report needs at least one employer listing."));
 return kpi+(state.page==="Internships & Placements"?activity+gaps:gaps+activity);
}
async function reports(){
 const user=state.user;
 const [m,r]=await Promise.all([portalGet("/portal/metrics"),state.page==="Reports"?apiGet("/institution/reports"):null]);
 if(state.user!==user)return "";
 state.metrics=m;
 if(!m)return platformSummary(r?.metrics);
 return (r?`<p>Report generated ${esc(when(r.generated_at))}</p>`:"")+institution(m);
}
function reviewNotice(){
 return empty("Review conversations will be available after the API update.");
}
function threadButton(id){
 return `<button data-act="chat" data-id="${id}">Open chat →</button>`;
}
function reviewTable(threads){
 return table(["Participant","Brief","Status","Conversation"],threads.map(r=>[esc(r.partner),esc(r.subject),esc(r.status),threadButton(r.id)]));
}
async function reviewPage(){
 const student=state.role==="Student";
 const [threads,clinics]=await Promise.all([portalGet("/reviews"),student?portalGet("/review-clinics"):[]]);
 if(!threads||!clinics)return reviewNotice();
 const request=student&&clinics.length?`<article class="card"><h2>Ask for a code review</h2>
   <form id="requestForm"><label>Class brief<select name="brief">${clinics.map(c=>`<option value="${c.id}" ${String(c.id)===state.learningFocus?"selected":""}>${esc(c.title)} · ${esc(c.mentor)}</option>`).join("")}</select></label>
   <label>What would you like reviewed?<textarea name="body" maxlength="1500" placeholder="Describe a test or share a project link." required></textarea></label>
   <button class="primary">Request review</button></form></article>`:"";
 const guide=student?"Faculty class briefs will appear here when published.":state.role==="Industry"?"Open a candidate to request a walkthrough.":"Publish a class brief for students to request feedback.";
 return section("Review conversations",'<button data-act="retry">Refresh</button>')+
  (threads.length?`<div class="grid">${threads.map(r=>`<article class="card"><span class="chip">${esc(r.status)}</span><h3>${esc(r.partner)}</h3><b>${esc(r.subject)}</b><p>${esc(r.last)}</p><small>${esc(when(r.date))}</small><div class="actions">${threadButton(r.id)}</div></article>`).join("")}</div>`:"")+
  request+(!request&&!threads.length?empty(guide,student?link("Learning","Learning Hub"):state.role==="Industry"?link("Candidates"):'<button data-act="publish">Publish a brief</button>'):"");
}
forms.requestForm=async form=>{
 const body=new FormData(form).get("body").trim();
 if(!body)throw Error("Describe your request first.");
 const target=form.dataset.job?{opportunity_id:Number(form.dataset.job),student_id:Number(form.dataset.student)}:{brief_id:Number(form.elements.brief.value)};
 const result=await apiPost("/reviews",{...target,body});
 if(!form.isConnected)return;
 if(!result.existing)form.reset();
 if(state.page==="Candidates")state.pipeline.reviews=await apiGet("/reviews");
 if(state.page==="Reviews")await render();
 await openChat(result.id);
 if(result.existing&&$("replyForm")?.hidden)return toast("This review is complete.");
 if(result.existing&&$("replyBox"))$("replyBox").value=body;
 toast(result.existing?"Existing conversation opened. Review your draft before sending.":"Review requested");
};
actions.chat=b=>openChat(Number(b.dataset.id));
async function openChat(id){
 const user=state.user;
 const thread=(await apiGet("/reviews")).find(t=>t.id===id);
 if(user!==state.user||!thread)return;
 clearInterval(refreshTimer);
 showSheet(thread.partner,`<div class="eyebrow">${esc(thread.subject)}</div>
   <div id="messages" role="log" aria-label="Messages">Loading messages…</div>
   <form id="replyForm" data-id="${id}"><label>Message<textarea id="replyBox" name="body" rows="3" required maxlength="1500" placeholder="Write a reply…"></textarea></label>
   <button class="primary">Send reply</button></form>
   <div id="chatFoot"></div>`);
 const panel=$("messages");
 $("replyBox").addEventListener("keydown",e=>{
   if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!e.isComposing){
     e.preventDefault();
     e.target.form.requestSubmit();
   }
 });
 let lastId=0;
 async function refresh(){
   const result=await apiGet("/reviews/"+id+"/messages");
   if(!panel.isConnected)return;
   const latest=result.messages.at(-1)?.id||0;
   if(latest<lastId)return;
   if(latest!==lastId){
     const follow=!lastId||panel.scrollHeight-panel.scrollTop-panel.clientHeight<60;
     if(!lastId)panel.replaceChildren();
     const incoming=result.messages.filter(m=>m.id>lastId);
     panel.insertAdjacentHTML("beforeend",incoming.map(m=>`<div class="bubble ${m.mine?"mine":""}">${esc(m.body)}<small>${m.mine?"You":esc(thread.partner)} · ${esc(when(m.date))}</small></div>`).join(""));
     lastId=latest;
     if(follow)panel.scrollTop=panel.scrollHeight;
   }
   const done=result.status==="Completed";
   $("replyForm").hidden=done;
   $("chatFoot").innerHTML=done?"Review completed":result.status==="In review"&&state.role!=="Student"?`<button data-act="complete" data-id="${id}">Complete review</button>`:"";
 }
 forms.replyForm=async form=>{
   const body=$("replyBox").value.trim();
   if(!body)throw Error("Write a message first.");
   await apiPost("/reviews/"+id+"/messages",{body});
   if(!panel.isConnected)return;
   form.reset();
   await refresh();
   panel.scrollTop=panel.scrollHeight;
 };
 await refresh();
 if(panel.isConnected)refreshTimer=setInterval(()=>{
   if(!document.hidden&&panel.isConnected)refresh().catch(()=>{if(panel.isConnected)toast("Could not update messages. Retrying…")});
 },6000);
}
actions.complete=async b=>{
 await apiPatch("/reviews/"+b.dataset.id+"/complete",{});
 if(b.isConnected){$("sheet").close();toast("Review completed");await render()}
};
actions.publish=()=>{
 const faculty=state.role==="Academician";
 showSheet("Publish a collaboration",`<form id="briefForm"><label>Title<input name="title" required maxlength="180"></label>
  <label>Type<select name="kind">${faculty?"<option>Class brief</option>":""}<option>Workshop</option><option>Research</option><option>Mentorship</option><option>Training</option></select></label>
  <label>Audience<select name="target_role"><option>Student</option><option>Academician</option><option>Industry</option><option>Institution</option><option>All</option></select></label>
  <label>Description<textarea name="description" required></textarea></label>
  <small>Briefs are public. Keep personal details out. Students can request a private review on a class brief.</small>
  <button class="primary">Publish</button></form>`);
};
forms.briefForm=async form=>{
 const data=Object.fromEntries(new FormData(form));
 if(data.kind==="Class brief"&&!["All","Student"].includes(data.target_role))throw Error("Select Student or All for a class brief.");
 await apiPost("/collaborations",{...data,provider:state.user.organization||state.user.name});
 if(form.isConnected){$("sheet").close();toast("Published");await go("Collaboration Hub")}
};
async function collaboration(){
 const page=state.page,canPost=["Industry","Academician"].includes(state.role);
 const list=await apiGet(canPost?"/collaborations":"/collaborations?role_name="+state.role);
 const kinds={Research:["Research"],Training:["Workshop","Training","FDP"],"Training Programs":["Training","Workshop","FDP"],Mentorship:["Class brief","Mentorship"]};
 const items=list.filter(x=>!kinds[page]||kinds[page].includes(x.kind)).filter(x=>page!=="Faculty Opportunities"||["Academician","All"].includes(x.target_role));
 return section("Open briefs",canPost?'<button class="primary" data-act="publish">+ Publish</button>':"")+
  `<div class="grid">${items.map(x=>`<article class="card"><span class="eyebrow">${esc(x.kind)} · ${esc(x.target_role)}</span><h3>${esc(x.title)}</h3><small>${esc(x.provider)}</small><p>${esc(x.description)}</p>
  ${x.kind==="Class brief"&&state.role==="Student"?`<button data-go="Reviews" data-focus="${x.id}">Ask for a review →</button>`:""}</article>`).join("")||empty("No briefs in this section.",link("Collaboration Hub","All collaborations"))}</div>`;
}
for(const page of ["Collaboration Hub","Faculty Opportunities","Research","Training","Training Programs","Mentorship"])pages[page]=collaboration;
for(const page of ["Skill Gap Analytics","Reports","Internships & Placements"])pages[page]=reports;
pages.Reviews=reviewPage;
