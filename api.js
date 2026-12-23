// A staging API can be selected on a preview URL with ?api=https%3A%2F%2F<service>.onrender.com%2Fapi.
try {
  const stagingApi = new URLSearchParams(window.location.search).get("api");
  if (stagingApi) {
    const parsedApi = new URL(stagingApi);
    if (parsedApi.protocol === "https:" && parsedApi.hostname === "skillbridge-api-staging.onrender.com" && parsedApi.pathname === "/api") {
      window.SKILLBRIDGE_API = parsedApi.origin + "/api";
    }
  }
} catch {}
window.SKILLBRIDGE_API = window.SKILLBRIDGE_API || 'https://skillbridge-api-98h0.onrender.com/api';
function authHeaders(){try{const token=localStorage.getItem('skillbridge_token');return token?{Authorization:`Bearer ${token}`}:{};}catch{return {}}}
async function apiRequest(path,options={}){const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),30000);try{const r=await fetch(window.SKILLBRIDGE_API+path,{credentials:'include',...options,signal:options.signal||controller.signal,headers:{'Content-Type':'application/json',...authHeaders(),...(options.headers||{})}});if(!r.ok){let m='Request failed ('+r.status+')';try{m=(await r.json()).detail||m}catch{}throw new Error(m)}return r.status===204?null:await r.json()}catch(e){if(e.name==='AbortError')throw new Error('The SkillBridge API took too long to respond. The server may be waking up; please try again.');if(e instanceof TypeError)throw new Error('Cannot reach the SkillBridge API. Check the backend deployment and CORS configuration, then try again.');throw e}finally{clearTimeout(timeout)}}
const apiGet=p=>apiRequest(p);const apiPost=(p,b)=>apiRequest(p,{method:'POST',body:JSON.stringify(b)});const apiPut=(p,b)=>apiRequest(p,{method:'PUT',body:JSON.stringify(b)});const apiPatch=(p,b)=>apiRequest(p,{method:'PATCH',body:JSON.stringify(b)});
async function loadBackendDataLegacy(){try{const o=await apiGet('/opportunities/all');state.opportunities=o.map(normalizeOpportunity);if(state.role==='Student'){const [r,a,p,l,port,c]=await Promise.all([apiGet('/recommendations'),apiGet('/applications/me'),apiGet('/skill-profiles/me'),apiGet('/learning/me'),apiGet('/portfolio'),apiGet('/collaborations?role_name=Student')]);state.recommendations=r.map(normalizeOpportunity);state.applications=a;state.profile=p;state.enrollments=l;state.portfolio=port;state.collaborations=c}state.backendOnline=true;await render();}catch(e){state.backendOnline=false;console.warn('Backend unavailable; demo fallback',e)}}
function normalizeOpportunity(o){return {...o,skills:Array.isArray(o.skills)?o.skills.join(' · '):String(o.skills||''),match:Number(o.match??0)}}