window.SKILLBRIDGE_API = window.SKILLBRIDGE_API || (location.hostname.endsWith('.vercel.app')
  ? '/api' : 'https://skillbridge-api-98h0.onrender.com/api');

function demoToken() { return sessionStorage.getItem('skillbridge_demo') || ''; }
function authHeaders() {
  const token = demoToken() || (window.SKILLBRIDGE_API === '/api' ? '' : localStorage.getItem('skillbridge_token'));
  return token ? {Authorization: 'Bearer ' + token} : {};
}
async function apiRequest(path, options={}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),30000);
  const demo = demoToken();
  const account = state.user;
  try {
    const response = await fetch(window.SKILLBRIDGE_API+path,{
      credentials: demo || path === '/auth/demo' ? 'omit' : 'include',
      ...options,signal:options.signal || controller.signal,
      headers:{'Content-Type':'application/json',...authHeaders(),...options.headers}
    });
    if(!response.ok){
      let detail;
      try { detail=(await response.json()).detail; } catch {}
      if(Array.isArray(detail)) detail=detail.map(item=>item.msg).join(' ');
      const error = new Error(detail || 'Request failed ('+response.status+')');
      error.status = response.status;
      if (response.status===401 && demo===demoToken() && account===state.user) {
        if (demo) sessionStorage.removeItem('skillbridge_demo');
        if (account && path!=='/auth/logout') {
          endSession();
          openLogin();
          toast(demo?'Demo expired. Choose a demo to restart.':'Session expired. Sign in again.');
        }
      }
      throw error;
    }
    return response.status===204 ? null : await response.json();
  } catch(e) {
    if(e.name==='AbortError') throw new Error('The server took too long. Please retry.');
    if(e instanceof TypeError) throw new Error('Cannot reach the SkillBridge API. Check your connection and try again.');
    throw e;
  } finally { clearTimeout(timeout); }
}
// During a staggered rollout only the new read endpoints may be missing.
async function portalGet(path) {
  try { return await apiGet(path); }
  catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}
const apiGet=p=>apiRequest(p);const apiPost=(p,b)=>apiRequest(p,{method:'POST',body:JSON.stringify(b)});const apiPut=(p,b)=>apiRequest(p,{method:'PUT',body:JSON.stringify(b)});const apiPatch=(p,b)=>apiRequest(p,{method:'PATCH',body:JSON.stringify(b)});
