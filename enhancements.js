// Each role uses its own API data. Student gaps and institution analytics stay separate.
function domainItems(title){
  const pattern={Research:/research|innovation/i,Training:/train|workshop|fdp/i,
    Mentorship:/mentor|coach/i}[title];
  return state.collaborations.filter(x=>!pattern || pattern.test([x.kind,x.title].join(" ")));
}
function collabCards(items){
  return `<div class="grid">${items.map(x=>`<article class="card">
    <span class="tag">${esc(x.kind)}</span><h3>${esc(x.title)}</h3>
    <p class="muted">${esc(x.provider)}</p><p>${esc(x.description)}</p>
    <span class="muted">${esc(x.status)}</span></article>`).join("") ||
    empty("No programs are currently available in this category.")}</div>`;
}
for(const title of ["Faculty Opportunities","Research","Training","Mentorship"]){
  pages[title]=async()=>{
    const items=await apiGet("/collaborations?role_name=Academician");
    if(state.role!=="Academician")return "";
    state.collaborations=items;
    return collabCards(domainItems(title));
  };
}
pages["Training Programs"]=()=>`<div class="section-title"><h2>My training programs</h2>
  <button class="btn-sm primary" onclick="postTraining()">Publish training</button></div>
  <div class="grid">${state.opportunities.filter(x=>x.type==="Training"&&x.owner_id===state.user.id)
    .map(opCard).join("")||empty("You have no open training programs.")}</div>`;
async function postTraining(){
  await go("Post Opportunity");
  if($("otype"))$("otype").value="Training";
}
async function updateProgress(id){
  const value=$("progress-"+id).valueAsNumber;
  if(!Number.isInteger(value)||value<0||value>100)return toast("Use a whole number from 0 to 100.");
  try{
    await apiPatch("/learning/"+id,{progress:value});
    state.enrollments=await apiGet("/learning/me");
    toast("Progress saved");
    await render();
  }catch(e){toast(e.message)}
}
async function showSkillMatches(skill){
  await go("Recommendations");
  if($("recommendationSearch")){
    $("recommendationSearch").value=skill;
    filterRecommendations();
  }
}

const narrow=matchMedia("(max-width:900px)");
function setMenu(open){
  const sidebar=$("sidebar");
  const visible=narrow.matches&&open;
  sidebar.classList.toggle("open",visible);
  sidebar.inert=narrow.matches&&!visible;
  $("menuToggle").setAttribute("aria-expanded",String(visible));
  $("menuBackdrop").hidden=!visible;
  if(visible)sidebar.querySelector("button.active")?.focus();
}
$("menuToggle").addEventListener("click",()=>setMenu(!$("sidebar").classList.contains("open")));
$("menuBackdrop").addEventListener("click",()=>setMenu(false));
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&$("sidebar").classList.contains("open")){
    setMenu(false);
    $("menuToggle").focus();
  }
});
narrow.addEventListener("change",()=>setMenu(false));
setMenu(false);
