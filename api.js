// Vercel proxies /api so the HttpOnly session works with third-party cookies blocked.
const onVercel = location.hostname.endsWith(".vercel.app");
const localHost = ["localhost", "127.0.0.1"].includes(location.hostname);
window.SKILLBRIDGE_API = window.SKILLBRIDGE_API || (onVercel ? "/api" :
  localHost ? "http://127.0.0.1:8000/api" : "https://skillbridge-api-98h0.onrender.com/api");
const sameOriginApi = new URL(window.SKILLBRIDGE_API,location.href).origin === location.origin;
let tabToken = "";
try {
  // Remove credentials left by older builds. Only separate-origin hosts need a fallback.
  localStorage.removeItem("skillbridge_token");
  localStorage.removeItem("skillbridge_user");
  if (!sameOriginApi) tabToken = sessionStorage.getItem("skillbridge_session") || "";
} catch {}
function setTabToken(token) {
  tabToken = sameOriginApi ? "" : token || "";
  try {
    if (tabToken) sessionStorage.setItem("skillbridge_session",tabToken);
    else sessionStorage.removeItem("skillbridge_session");
  } catch {}
}
async function apiRequest(path,options={}) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),65000);
  const currentAccount = state.user;
  const headers = {...options.headers};
  if (options.body) headers["Content-Type"]="application/json";
  if (tabToken) headers.Authorization="Bearer "+tabToken;
  try {
    const response = await fetch(window.SKILLBRIDGE_API+path,{
      credentials:"include",cache:"no-store",...options,signal:controller.signal,headers
    });
    if (!response.ok) {
      let detail;
      try { detail = (await response.json()).detail; } catch {}
      if (Array.isArray(detail)) detail=detail.map(item=>item.msg).join(" ");
      if (response.status===401 && currentAccount && currentAccount===state.user && !path.startsWith("/auth/")) {
        endSession();
        openLogin();
        toast("Your session expired. Please sign in again.");
      }
      const error = new Error(detail || "Request failed ("+response.status+")");
      error.status=response.status;
      throw error;
    }
    return response.status===204 ? null : await response.json();
  } catch (err) {
    if (err.name==="AbortError") throw new Error("The server took too long to respond. Please try again.");
    if (err instanceof TypeError) throw new Error("Cannot reach SkillBridge. Check your connection and try again.");
    throw err;
  } finally { clearTimeout(timer); }
}
const apiGet=path=>apiRequest(path);
const apiPost=(path,body)=>apiRequest(path,{method:"POST",body:JSON.stringify(body)});
const apiPut=(path,body)=>apiRequest(path,{method:"PUT",body:JSON.stringify(body)});
const apiPatch=(path,body)=>apiRequest(path,{method:"PATCH",body:JSON.stringify(body)});
