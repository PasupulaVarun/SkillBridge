if __package__:
    from . import demo_store
else:
    import demo_store
from datetime import datetime, timedelta, timezone
import hashlib, secrets, re, os, json, urllib.parse, urllib.request, asyncio
from fastapi.responses import StreamingResponse
from typing import Optional, List
from fastapi import FastAPI, Depends, HTTPException, Header, Cookie, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, EmailStr
from sqlalchemy import create_engine, String, Integer, Float, Text, select, func, text as sql_text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, Session, sessionmaker
try:
    from pgvector.sqlalchemy import Vector
except Exception:
    Vector = None

RAW_DATABASE_URL=os.getenv("DATABASE_URL","").strip()
# Render should inject a real postgres:// or postgresql:// URL. If an old/manual
# deployment leaves a placeholder or malformed value, fall back safely to SQLite
# instead of crashing during import. A valid DATABASE_URL always wins.
if RAW_DATABASE_URL.startswith(("postgres://","postgresql://","sqlite:///")):
    DATABASE_URL=RAW_DATABASE_URL
else:
    DATABASE_URL="sqlite:///./skillbridge.db"
engine=create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread":False} if DATABASE_URL.startswith("sqlite") else {},
    pool_pre_ping=True
)
SessionLocal=sessionmaker(bind=engine,autoflush=False,autocommit=False)
class Base(DeclarativeBase): pass

class User(Base):
    __tablename__="users"; id:Mapped[int]=mapped_column(Integer,primary_key=True); name:Mapped[str]=mapped_column(String(160)); email:Mapped[str]=mapped_column(String(200),unique=True,index=True); password_hash:Mapped[str]=mapped_column(String(300)); role:Mapped[str]=mapped_column(String(40)); organization:Mapped[str]=mapped_column(String(200),default="")
class SessionToken(Base):
    __tablename__="session_tokens"; id:Mapped[int]=mapped_column(Integer,primary_key=True); token:Mapped[str]=mapped_column(String(160),unique=True,index=True); user_id:Mapped[int]=mapped_column(Integer); expires_at:Mapped[str]=mapped_column(String(50))
class Opportunity(Base):
    __tablename__="opportunities"; id:Mapped[int]=mapped_column(Integer,primary_key=True); title:Mapped[str]=mapped_column(String(200)); type:Mapped[str]=mapped_column(String(60)); provider:Mapped[str]=mapped_column(String(200)); location:Mapped[str]=mapped_column(String(120)); skills:Mapped[str]=mapped_column(Text,default=""); description:Mapped[str]=mapped_column(Text,default=""); status:Mapped[str]=mapped_column(String(40),default="Published"); owner_id:Mapped[int]=mapped_column(Integer,default=0)
class MarketJob(Base):
    __tablename__="market_jobs"
    id:Mapped[int]=mapped_column(Integer,primary_key=True)
    external_id:Mapped[str]=mapped_column(String(180),unique=True,index=True)
    source:Mapped[str]=mapped_column(String(80),index=True)
    title:Mapped[str]=mapped_column(String(240))
    company:Mapped[str]=mapped_column(String(200),default="")
    location:Mapped[str]=mapped_column(String(160),default="")
    description:Mapped[str]=mapped_column(Text,default="")
    url:Mapped[str]=mapped_column(Text,default="")
    created_external:Mapped[str]=mapped_column(String(80),default="")
    fetched_at:Mapped[str]=mapped_column(String(50))
    skills:Mapped[str]=mapped_column(Text,default="")
    dedupe_key:Mapped[str]=mapped_column(String(180),index=True)

class Application(Base):
    __tablename__="applications"; id:Mapped[int]=mapped_column(Integer,primary_key=True); student_id:Mapped[int]=mapped_column(Integer); opportunity_id:Mapped[int]=mapped_column(Integer); status:Mapped[str]=mapped_column(String(40),default="Submitted"); created_at:Mapped[str]=mapped_column(String(50),default=lambda:datetime.now(timezone.utc).isoformat())
class ExternalApplication(Base):
    __tablename__="external_applications"; id:Mapped[int]=mapped_column(Integer,primary_key=True); student_id:Mapped[int]=mapped_column(Integer,index=True); market_job_id:Mapped[int]=mapped_column(Integer,index=True); status:Mapped[str]=mapped_column(String(40),default="Tracked"); created_at:Mapped[str]=mapped_column(String(50),default=lambda:datetime.now(timezone.utc).isoformat())
class SkillProfile(Base):
    __tablename__="skill_profiles"; id:Mapped[int]=mapped_column(Integer,primary_key=True); owner_id:Mapped[int]=mapped_column(Integer,unique=True); technical_score:Mapped[float]=mapped_column(Float,default=0); soft_score:Mapped[float]=mapped_column(Float,default=0); strengths:Mapped[str]=mapped_column(Text,default=""); gaps:Mapped[str]=mapped_column(Text,default=""); skills:Mapped[str]=mapped_column(Text,default=""); interests:Mapped[str]=mapped_column(Text,default="")
class LearningItem(Base):
    __tablename__="learning_items"; id:Mapped[int]=mapped_column(Integer,primary_key=True); title:Mapped[str]=mapped_column(String(200)); kind:Mapped[str]=mapped_column(String(60)); provider:Mapped[str]=mapped_column(String(160)); skills:Mapped[str]=mapped_column(Text,default="")
class Enrollment(Base):
    __tablename__="enrollments"; id:Mapped[int]=mapped_column(Integer,primary_key=True); user_id:Mapped[int]=mapped_column(Integer); item_id:Mapped[int]=mapped_column(Integer); status:Mapped[str]=mapped_column(String(40),default="In Progress"); progress:Mapped[int]=mapped_column(Integer,default=0)
class PortfolioItem(Base):
    __tablename__="portfolio_items"; id:Mapped[int]=mapped_column(Integer,primary_key=True); user_id:Mapped[int]=mapped_column(Integer); title:Mapped[str]=mapped_column(String(200)); kind:Mapped[str]=mapped_column(String(60)); description:Mapped[str]=mapped_column(Text,default=""); skills:Mapped[str]=mapped_column(Text,default=""); verified:Mapped[bool]=mapped_column(default=False)
class Collaboration(Base):
    __tablename__="collaborations"; id:Mapped[int]=mapped_column(Integer,primary_key=True); title:Mapped[str]=mapped_column(String(200)); kind:Mapped[str]=mapped_column(String(60)); provider:Mapped[str]=mapped_column(String(200)); description:Mapped[str]=mapped_column(Text,default=""); target_role:Mapped[str]=mapped_column(String(40),default="All"); status:Mapped[str]=mapped_column(String(40),default="Open")
PGVECTOR_ENABLED=False
try:
    if DATABASE_URL.startswith(("postgres://","postgresql://")):
        with engine.begin() as _conn:
            _conn.execute(sql_text("CREATE EXTENSION IF NOT EXISTS vector"))
        PGVECTOR_ENABLED = Vector is not None
except Exception as _vector_error:
    print(f"pgvector unavailable: {_vector_error}")

class Notification(Base):
    __tablename__="notifications"
    id:Mapped[int]=mapped_column(Integer,primary_key=True)
    user_id:Mapped[int]=mapped_column(Integer,index=True)
    type:Mapped[str]=mapped_column(String(40),default="system")
    title:Mapped[str]=mapped_column(String(200))
    message:Mapped[str]=mapped_column(Text,default="")
    created_at:Mapped[str]=mapped_column(String(50),default=lambda:datetime.now(timezone.utc).isoformat(),index=True)
    is_read:Mapped[bool]=mapped_column(default=False,index=True)

if PGVECTOR_ENABLED:
    class SemanticDocument(Base):
        __tablename__="semantic_documents"
        id:Mapped[int]=mapped_column(Integer,primary_key=True)
        entity_type:Mapped[str]=mapped_column(String(40),index=True)
        entity_id:Mapped[str]=mapped_column(String(80),index=True)
        content:Mapped[str]=mapped_column(Text)
        embedding:Mapped[list]=mapped_column(Vector(1536))
        updated_at:Mapped[str]=mapped_column(String(50),default=lambda:datetime.now(timezone.utc).isoformat())

class BriefOwner(Base):
    __tablename__ = "brief_owners"
    collaboration_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(index=True)


class Review(Base):
    __tablename__ = "portal_reviews"
    id: Mapped[int] = mapped_column(primary_key=True)
    sender_id: Mapped[int] = mapped_column(index=True)
    recipient_id: Mapped[int] = mapped_column(index=True)
    opportunity_id: Mapped[int] = mapped_column(default=0)
    brief_id: Mapped[int] = mapped_column(default=0)
    subject: Mapped[str] = mapped_column(String(180))
    initial_score: Mapped[Optional[float]] = mapped_column(nullable=True)
    status: Mapped[str] = mapped_column(default="Pending")
    thread_key: Mapped[str] = mapped_column(String(120), unique=True)


class ReviewMessage(Base):
    __tablename__ = "review_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    review_id: Mapped[int] = mapped_column(index=True)
    author_id: Mapped[int] = mapped_column()
    body: Mapped[str] = mapped_column(Text)
    date: Mapped[str] = mapped_column(default=lambda: datetime.now(timezone.utc).isoformat())


Base.metadata.create_all(engine)

app=FastAPI(title="SkillBridge API",version="2.0.0")
FRONTEND_ORIGIN=os.getenv("FRONTEND_ORIGIN","").strip()
ALLOWED_ORIGINS=[x.strip() for x in FRONTEND_ORIGIN.split(",") if x.strip()] or ["http://localhost:5500","http://127.0.0.1:5500"]
# Production frontend may run on Render or Vercel. Keep explicit configured
# origins preferred, while allowing the platform preview/production hosts.
ALLOWED_ORIGIN_REGEX=r"^https://([a-z0-9-]+\.)*(onrender\.com|vercel\.app)$"
app.add_middleware(CORSMiddleware,allow_origins=ALLOWED_ORIGINS,allow_origin_regex=ALLOWED_ORIGIN_REGEX,allow_credentials=True,allow_methods=["*"],allow_headers=["*"])
ROLES={"Student","Academician","Industry","Institution"}

def db(authorization: Optional[str] = Header(None)):
    token = demo_store.bearer(authorization)
    s = demo_store.open_session(token) if token.startswith(demo_store.PREFIX) else SessionLocal()
    try: yield s
    finally: s.close()

def hp(password,salt=None):
    salt=salt or secrets.token_hex(16)
    return salt+"$"+hashlib.pbkdf2_hmac("sha256",password.encode(),salt.encode(),120000).hex()
def vp(password,stored):
    try:
        salt,digest=stored.split("$",1)
        return secrets.compare_digest(hashlib.pbkdf2_hmac("sha256",password.encode(),salt.encode(),120000).hex(),digest)
    except Exception: return False
def payload(u): return {"id":u.id,"name":u.name,"email":u.email,"role":u.role,"organization":u.organization}
def current(authorization:Optional[str]=Header(None),skillbridge_session:Optional[str]=Cookie(None),s:Session=Depends(db)):
    t = demo_store.bearer(authorization) if s.info.get("demo") else (skillbridge_session or "").strip()
    if not t and authorization and authorization.lower().startswith("bearer "):
        t=authorization.split(" ",1)[1].strip()
    if not t: raise HTTPException(401,"Authentication required")
    st=s.scalar(select(SessionToken).where(SessionToken.token==t))
    if not st or datetime.fromisoformat(st.expires_at)<=datetime.now(timezone.utc): raise HTTPException(401,"Session expired or invalid")
    u=s.get(User,st.user_id)
    if not u: raise HTTPException(401,"User not found")
    return u
def role(*roles):
    def dep(u:User=Depends(current)):
        if u.role not in roles: raise HTTPException(403,"This action is not available for your role")
        return u
    return dep
def parts(v): return [x.strip() for x in (v or "").split(",") if x.strip()]
ALIASES={"ml":"machine learning","ai/ml":"machine learning","machine-learning":"machine learning","js":"javascript","reactjs":"react","nodejs":"node","postgres":"postgresql","dsa":"data structures"}
def norm(v): return ALIASES.get(re.sub(r"\s+"," ",v.strip().lower()),re.sub(r"\s+"," ",v.strip().lower()))
def match(profile,required):
    p={norm(x) for x in profile}; r={norm(x) for x in required}; hit=sorted(p&r); miss=sorted(r-p)
    coverage=round(len(hit)/len(r)*100) if r else 0
    sem=round(min(100,coverage+len({x for x in p if any(a in x or x in a for a in r)})*5))
    return {"matched_skills":hit,"missing_skills":miss,"skill_coverage":coverage,"semantic_similarity":sem}
def score(p,required):
    m=match(p.get("skills",[]),required)
    total=round(.55*m["skill_coverage"]+.20*m["semantic_similarity"]+.15*p.get("technical_score",0)+.10*p.get("soft_score",0))
    return {**m,"match":total,"score_breakdown":{"skill_coverage":round(.55*m["skill_coverage"],1),"semantic_similarity":round(.20*m["semantic_similarity"],1),"technical":round(.15*p.get("technical_score",0),1),"soft_skills":round(.10*p.get("soft_score",0),1)}}

def score_for_profile(profile, required, context=""):
    result=score(profile, required)
    raw_interests=[str(x).strip() for x in profile.get("interests",[]) if str(x).strip()]
    interests=[norm(x) for x in raw_interests]
    if not interests:
        result["career_interest_match"]=0
        return result
    raw_hay=str(context or "").lower()
    hay=norm(context)
    matched=[i for i,interest in enumerate(interests) if interest and (interest in hay or raw_interests[i].lower() in raw_hay)]
    interest_match=round(len(matched)/len(interests)*100)
    if not matched:
        tokens={t for t in re.findall(r"[a-z0-9+#.]+",hay) if len(t)>2}
        wanted={t for value in raw_interests+interests for t in re.findall(r"[a-z0-9+#.]+",value.lower()) if len(t)>2}
        interest_match=round(len(tokens & wanted)/len(wanted)*100) if wanted else 0
    base_match=result["match"]
    result["career_interest_match"]=interest_match
    result["match"]=round(base_match*0.85+interest_match*0.15)
    result["score_breakdown"]["career_interest"]=round(interest_match*0.15,1)
    for key in ("skill_coverage","semantic_similarity","technical","soft_skills"):
        result["score_breakdown"][key]=round(result["score_breakdown"][key]*0.85,1)
    return result


class Register(BaseModel): name:str=Field(min_length=2); email:EmailStr; password:str=Field(min_length=6); role:str="Student"; organization:str=""
class Login(BaseModel): email:EmailStr; password:str
class OpportunityIn(BaseModel): title:str; type:str="Internship"; provider:str=""; location:str="Flexible"; skills:List[str]=[]; description:str=""
class ApplicationIn(BaseModel):
    opportunity_id:Optional[int]=None
    market_job_id:Optional[int]=None
class ProfileIn(BaseModel): technical_score:float=0; soft_score:float=0; strengths:List[str]=[]; gaps:List[str]=[]; skills:List[str]=[]; interests:List[str]=[]
class PortfolioIn(BaseModel): title:str; kind:str="Project"; description:str=""; skills:List[str]=[]
class ProgressIn(BaseModel): progress:int=Field(ge=0,le=100)
class PasswordChange(BaseModel):
    current_password:str=Field(min_length=6)
    new_password:str=Field(min_length=8)
class CollaborationIn(BaseModel): title:str; kind:str="Workshop"; provider:str=""; description:str=""; target_role:str="Student"

def op(o):
    category="skillbridge_industry" if o.owner_id else "demo"
    if "Demo marketplace listing" in (o.description or ""): category="demo"
    return {"id":o.id,"title":o.title,"type":o.type,"provider":o.provider,"location":o.location,"skills":parts(o.skills),"description":o.description,"status":o.status,"owner_id":o.owner_id,"source_category":category,"live":False}
def prof(p): return {"technical_score":p.technical_score,"soft_score":p.soft_score,"strengths":parts(p.strengths),"gaps":parts(p.gaps),"skills":parts(p.skills),"interests":parts(p.interests)}

@app.get("/api/health")
def health(): return {"status":"ok","service":"SkillBridge API","version":"2.0.0"}

@app.post("/api/auth/register",status_code=201)
def register(x:Register,s:Session=Depends(db)):
    if x.role not in ROLES: raise HTTPException(400,"Invalid role")
    if s.scalar(select(User).where(User.email==x.email.lower())): raise HTTPException(409,"Email already registered")
    u=User(name=x.name.strip(),email=x.email.lower(),password_hash=hp(x.password),role=x.role,organization=x.organization.strip()); s.add(u); s.commit(); s.refresh(u); return {"user":payload(u)}
@app.post("/api/auth/login")
def login(x:Login,response:Response,s:Session=Depends(db)):
    u=s.scalar(select(User).where(User.email==x.email.lower()))
    if not u or not vp(x.password,u.password_hash): raise HTTPException(401,"Invalid email or password")
    exp=datetime.now(timezone.utc)+timedelta(hours=12); token=secrets.token_urlsafe(48); s.add(SessionToken(token=token,user_id=u.id,expires_at=exp.isoformat())); s.commit()
    response.set_cookie("skillbridge_session",token,max_age=12*60*60,httponly=True,secure=True,samesite="none",path="/")
    return {"expires_at":exp.isoformat(),"token":token,"user":payload(u)}
@app.get("/api/auth/me")
def me(u:User=Depends(current)): return payload(u)

@app.post("/api/auth/change-password")
def change_password(x:PasswordChange,u:User=Depends(current),s:Session=Depends(db)):
    if not vp(x.current_password,u.password_hash): raise HTTPException(401,"Current password is incorrect")
    u.password_hash=hp(x.new_password); s.commit()
    s.query(SessionToken).filter(SessionToken.user_id==u.id).delete(synchronize_session=False); s.commit()
    return {"ok":True,"message":"Password changed; please log in again."}

@app.post("/api/auth/logout")
def logout(response:Response,authorization:Optional[str]=Header(None),skillbridge_session:Optional[str]=Cookie(None),s:Session=Depends(db)):
    t = demo_store.bearer(authorization) if s.info.get("demo") else (skillbridge_session or "").strip()
    if not t and authorization and authorization.lower().startswith("bearer "): t=authorization.split(" ",1)[1].strip()
    if t:
        st=s.scalar(select(SessionToken).where(SessionToken.token==t))
        if st: s.delete(st); s.commit()
    if s.info.get("demo"):
        s.close()
        demo_store.release(t)
    else:
        response.delete_cookie("skillbridge_session",path="/")
    return {"ok":True}

MARKET_TTL=300

def _http_json(url,timeout=15):
    req=urllib.request.Request(url,headers={"User-Agent":"SkillBridge/2.2"})
    with urllib.request.urlopen(req,timeout=timeout) as r: return json.loads(r.read().decode("utf-8"))

def _dedupe_key(title,company,location):
    raw="|".join(norm(x) for x in [title,company,location])
    return hashlib.sha256(raw.encode()).hexdigest()[:64]

def _infer_skills(text):
    catalog=["Python","Java","C++","C","JavaScript","TypeScript","React","Next.js","HTML","CSS","Node.js","FastAPI","Django","Flask","PostgreSQL","SQL","MongoDB","Git","Docker","AWS","Azure","Linux","Kubernetes","Pandas","NumPy","Scikit-learn","Machine Learning","Deep Learning","Data Science","TensorFlow","PyTorch","NLP","Computer Vision","Cybersecurity","Networking","Excel","Power BI","Communication","Problem Solving"]
    hay=(text or "").lower()
    return [x for x in catalog if x.lower() in hay]

def _fetch_adzuna(q,location,limit):
    app_id=os.getenv("ADZUNA_APP_ID","").strip(); app_key=os.getenv("ADZUNA_APP_KEY","").strip()
    if not (app_id and app_key): return []
    country=os.getenv("ADZUNA_COUNTRY","in").strip().lower()
    params=urllib.parse.urlencode({"app_id":app_id,"app_key":app_key,"results_per_page":limit,"what":q,"where":location})
    raw=_http_json(f"https://api.adzuna.com/v1/api/jobs/{country}/search/1?{params}")
    return [{"external_id":"adzuna-"+str(x.get("id")),"source":"Adzuna","title":x.get("title",""),"company":(x.get("company") or {}).get("display_name","Unknown"),"location":(x.get("location") or {}).get("display_name",location),"description":x.get("description",""),"url":x.get("redirect_url",""),"created_external":x.get("created","")} for x in raw.get("results",[])]

def ingest_market_jobs(q="software engineer",location="India",limit=40,s=None):
    if s is not None and s.info.get("demo"): return 0
    own_session=s is None
    s=s or SessionLocal()
    fetched=datetime.now(timezone.utc).isoformat()
    try:
        raw_jobs=_fetch_adzuna(q,location,limit)
        for x in raw_jobs:
            row=s.scalar(select(MarketJob).where(MarketJob.external_id==x["external_id"])) or MarketJob(external_id=x["external_id"])
            row.source=x["source"];row.title=x["title"];row.company=x["company"];row.location=x["location"];row.description=x["description"];row.url=x["url"];row.created_external=x["created_external"];row.fetched_at=fetched;row.skills=", ".join(_infer_skills(" ".join([x["title"],x["description"]]))) ;row.dedupe_key=_dedupe_key(x["title"],x["company"],x["location"])
            s.add(row)
        s.commit()
        return len(raw_jobs)
    finally:
        if own_session: s.close()

@app.post("/api/market/sync")
def market_sync(x:dict=None,s:Session=Depends(db)):
    secret=os.getenv("MARKET_SYNC_SECRET","").strip()
    if secret and (x or {}).get("secret")!=secret: raise HTTPException(401,"Invalid market sync secret")
    n=ingest_market_jobs(s=s)
    return {"ok":True,"ingested":n,"source":"Adzuna" if n else "unconfigured","fetched_at":datetime.now(timezone.utc).isoformat()}

@app.get("/api/market/jobs")
def market_jobs(q:Optional[str]="",location:Optional[str]="India",limit:int=20,u:User=Depends(role("Student")),s:Session=Depends(db)):
    limit=max(5,min(limit,40))
    p=s.scalar(select(SkillProfile).where(SkillProfile.owner_id==u.id))
    profile=prof(p) if p else {"skills":[],"interests":[]}
    requested=(q or "").strip()
    skill_query=" ".join(profile.get("skills",[])[:5]).strip()
    if not requested or requested.lower()=="software engineer": requested=skill_query or "software engineer"
    rows=list(s.scalars(select(MarketJob).order_by(MarketJob.fetched_at.desc()).limit(500)).all())
    now=datetime.now(timezone.utc)
    fresh=bool(rows and all((now-datetime.fromisoformat(r.fetched_at)).total_seconds()<MARKET_TTL for r in rows[:min(40,len(rows))]))
    if not fresh:
        try:
            ingest_market_jobs(q=requested,location=location or "India",limit=40,s=s)
            rows=list(s.scalars(select(MarketJob).order_by(MarketJob.fetched_at.desc()).limit(500)).all())
        except Exception as e: print(f"Market refresh failed: {e}")
    terms=[norm(x) for x in re.findall(r"[A-Za-z0-9+#.]+",requested) if x.strip()]
    if terms: rows=[r for r in rows if any(t in norm(" ".join([r.title,r.company,r.description,r.skills])) for t in terms)]
    if location: rows=[r for r in rows if location.lower() in r.location.lower() or "remote" in r.location.lower()]
    jobs=[]
    for r in rows[:limit]:
        req=parts(r.skills) or _infer_skills(r.title+" "+r.description)
        jobs.append({"id":"market-"+str(r.id),"market_job_id":r.id,"title":r.title,"company":r.company,"location":r.location,"description":r.description,"url":r.url,"created":r.created_external,"source":r.source,"skills":req,"source_category":"live_external","live":True,"fetched_at":r.fetched_at,"match":score(profile,req)["match"] if p else 0})
    jobs.sort(key=lambda x:x.get("match",0),reverse=True)
    return {"jobs":jobs,"source":jobs[0]["source"] if jobs else "unconfigured","fetched_at":max((r.fetched_at for r in rows),default=None),"live":bool(jobs),"stored_count":len(rows),"query":requested,"profile_skills":profile.get("skills",[])}

@app.get("/api/opportunities")
def opportunities(q:Optional[str]="",location:Optional[str]="",kind:Optional[str]="",skills:Optional[str]="",remote:Optional[bool]=None,page:int=1,limit:int=20,s:Session=Depends(db)):
    page=max(1,page); limit=max(5,min(limit,50)); rows=list(s.scalars(select(Opportunity).where(Opportunity.status!="Closed").order_by(Opportunity.id.desc())).all())
    wanted=[norm(x) for x in (skills or "").split(",") if x.strip()]
    out=[]
    for o in rows:
        text=(o.title+" "+o.provider+" "+o.description).lower()
        if q and q.lower() not in text: continue
        if location and location.lower() not in o.location.lower(): continue
        if kind and kind.lower()!=o.type.lower(): continue
        if remote is True and "remote" not in o.location.lower(): continue
        if wanted and not any(w in {norm(x) for x in parts(o.skills)} for w in wanted): continue
        out.append(op(o))
    start=(page-1)*limit
    return {"items":out[start:start+limit],"total":len(out),"page":page,"limit":limit,"pages":(len(out)+limit-1)//limit if out else 0}

@app.get("/api/opportunities/{oid}/applications")
def opportunity_applications(oid:int,u:User=Depends(role("Industry")),s:Session=Depends(db)):
    o=s.get(Opportunity,oid)
    if not o or o.owner_id!=u.id: raise HTTPException(404,"Opportunity not found")
    rows=s.scalars(select(Application).where(Application.opportunity_id==oid).order_by(Application.id.desc())).all()
    out=[]
    for a in rows:
        student=s.get(User,a.student_id)
        profile=s.scalar(select(SkillProfile).where(SkillProfile.owner_id==a.student_id))
        out.append({"id":a.id,"status":a.status,"created_at":a.created_at,"student":{"id":student.id,"name":student.name,"email":student.email} if student else None,"match":score(prof(profile),parts(o.skills)) if profile else None})
    return out

@app.get("/api/opportunities/all")
def opportunities_all(s:Session=Depends(db)):
    return [op(x) for x in s.scalars(select(Opportunity).where(Opportunity.status!="Closed").order_by(Opportunity.id.desc())).all()]

@app.post("/api/opportunities",status_code=201)
def create_opportunity(x:OpportunityIn,u:User=Depends(role("Industry")),s:Session=Depends(db)):
    o=Opportunity(title=x.title,type=x.type,provider=x.provider or u.organization or u.name,location=x.location,skills=", ".join(x.skills),description=x.description,owner_id=u.id)
    s.add(o); s.commit(); s.refresh(o)
    _index_opportunity(o,s)
    for student in s.scalars(select(User).where(User.role=="Student")).all():
        s.add(Notification(user_id=student.id,type="opportunity",title="New opportunity",message=o.title))
    s.commit()
    return op(o)
@app.patch("/api/opportunities/{oid}/close")
def close_opportunity(oid:int,u:User=Depends(role("Industry")),s:Session=Depends(db)):
    o=s.get(Opportunity,oid)
    if not o or o.owner_id!=u.id: raise HTTPException(404,"Opportunity not found")
    o.status="Closed"; s.commit(); return op(o)

@app.get("/api/skill-profiles/me")
def get_profile(u:User=Depends(role("Student")),s:Session=Depends(db)):
    p=s.scalar(select(SkillProfile).where(SkillProfile.owner_id==u.id)); return prof(p) if p else None
@app.put("/api/skill-profiles")
def save_profile(x:ProfileIn,u:User=Depends(role("Student")),s:Session=Depends(db)):
    p=s.scalar(select(SkillProfile).where(SkillProfile.owner_id==u.id))
    if not p: p=SkillProfile(owner_id=u.id); s.add(p)
    p.technical_score=x.technical_score;p.soft_score=x.soft_score;p.strengths=", ".join(x.strengths);p.gaps=", ".join(x.gaps);p.skills=", ".join(x.skills);p.interests=", ".join(x.interests);s.commit();s.refresh(p);return prof(p)
@app.get("/api/recommendations")
def recommendations(u:User=Depends(role("Student")),s:Session=Depends(db)):
    p=s.scalar(select(SkillProfile).where(SkillProfile.owner_id==u.id))
    profile=prof(p) if p else {"skills":[],"technical_score":0,"soft_score":0,"interests":[]}
    if p and (profile.get("skills") or profile.get("interests")):
        q=" ".join((profile.get("skills") or [])[:5] + (profile.get("interests") or [])[:2])
        try: ingest_market_jobs(q=q or "software engineer",location="India",limit=40,s=s)
        except Exception as e: print(f"Recommendation market refresh failed: {e}")
    out=[]
    for o in s.scalars(select(Opportunity).where(Opportunity.status!="Closed")).all():
        context=" ".join([o.title,o.type,o.provider,o.location,o.description])
        out.append({**op(o),**score_for_profile(profile,parts(o.skills),context)})
    for j in s.scalars(select(MarketJob).order_by(MarketJob.fetched_at.desc()).limit(100)).all():
        req=parts(j.skills) or _infer_skills(j.title+" "+j.description)
        context=" ".join([j.title,j.company,j.location,j.description])
        out.append({"id":"market-"+str(j.id),"market_job_id":j.id,"title":j.title,"type":"External Job","provider":j.company,"location":j.location,"skills":req,"description":j.description,"status":"Live","owner_id":None,"source_category":"live_external","live":True,"url":j.url,"source":j.source,**score_for_profile(profile,req,context)})
    return sorted(out,key=lambda x:(x["match"],x["skill_coverage"]),reverse=True)
@app.post("/api/applications",status_code=201)
def apply(x:ApplicationIn,u:User=Depends(role("Student")),s:Session=Depends(db)):
    if x.market_job_id is not None:
        j=s.get(MarketJob,x.market_job_id)
        if not j: raise HTTPException(404,"Live market opportunity not found")
        existing=s.scalar(select(ExternalApplication).where(ExternalApplication.student_id==u.id,ExternalApplication.market_job_id==j.id))
        if existing: raise HTTPException(409,"Already tracked in your applications")
        a=ExternalApplication(student_id=u.id,market_job_id=j.id); s.add(a)
        s.add(Notification(user_id=u.id,type="application",title="Live opportunity tracked",message=f"{j.title} was added to your Applications. Open the employer site to complete the external application."))
        s.commit(); s.refresh(a)
        return {"id":"market-"+str(a.id),"status":a.status,"created_at":a.created_at,"source_category":"live_external","opportunity":{"id":"market-"+str(j.id),"market_job_id":j.id,"title":j.title,"type":"External Job","provider":j.company,"location":j.location,"skills":parts(j.skills),"url":j.url,"source":j.source,"live":True}}
    if x.opportunity_id is None: raise HTTPException(400,"Provide opportunity_id or market_job_id")
    o=s.get(Opportunity,x.opportunity_id)
    if not o or o.status=="Closed": raise HTTPException(404,"Opportunity not available")
    if s.scalar(select(Application).where(Application.student_id==u.id,Application.opportunity_id==o.id)): raise HTTPException(409,"Already applied")
    a=Application(student_id=u.id,opportunity_id=o.id);s.add(a);s.commit();s.refresh(a)
    s.add(Notification(user_id=u.id,type="application",title="Application submitted",message=f"Your application for {o.title} was submitted."))
    if o.owner_id: s.add(Notification(user_id=o.owner_id,type="application",title="New application",message=f"{u.name} applied for {o.title}."))
    s.commit()
    return {"id":a.id,"status":a.status,"created_at":a.created_at,"source_category":op(o)["source_category"],"opportunity":op(o)}
@app.get("/api/applications/me")
def applications_me(u:User=Depends(role("Student")),s:Session=Depends(db)):
    internal=s.scalars(select(Application).where(Application.student_id==u.id).order_by(Application.id.desc())).all()
    external=s.scalars(select(ExternalApplication).where(ExternalApplication.student_id==u.id).order_by(ExternalApplication.id.desc())).all()
    out=[]
    for a in internal:
        o=s.get(Opportunity,a.opportunity_id)
        if o: out.append({"id":a.id,"status":a.status,"created_at":a.created_at,"source_category":op(o)["source_category"],"opportunity":op(o)})
    for a in external:
        j=s.get(MarketJob,a.market_job_id)
        if j: out.append({"id":"market-"+str(a.id),"status":a.status,"created_at":a.created_at,"source_category":"live_external","opportunity":{"id":"market-"+str(j.id),"market_job_id":j.id,"title":j.title,"type":"External Job","provider":j.company,"location":j.location,"skills":parts(j.skills),"url":j.url,"source":j.source,"live":True}})
    return sorted(out,key=lambda x:x.get("created_at",""),reverse=True)

@app.patch("/api/applications/{aid}/status")
def application_status(aid:int,status:str,u:User=Depends(role("Industry")),s:Session=Depends(db)):
    a=s.get(Application,aid);o=s.get(Opportunity,a.opportunity_id) if a else None
    if not a or not o or o.owner_id!=u.id: raise HTTPException(404,"Application not found")
    if status not in {"Under Review","Shortlisted","Interview","Selected","Rejected"}: raise HTTPException(400,"Invalid status")
    a.status=status
    s.add(Notification(user_id=a.student_id,type="application",title="Application updated",message=f"{o.title}: {status}"))
    s.commit()
    return {"id":a.id,"status":a.status}

@app.get("/api/candidates/{oid}")
def candidates(oid:int,u:User=Depends(role("Industry")),s:Session=Depends(db)):
    o=s.get(Opportunity,oid)
    if not o or o.owner_id not in (0,u.id): raise HTTPException(404,"Opportunity not found")
    out=[]
    for st in s.scalars(select(User).where(User.role=="Student")).all():
        p=s.scalar(select(SkillProfile).where(SkillProfile.owner_id==st.id))
        if p: out.append({"student":st.name,"student_id":st.id,**score(prof(p),parts(o.skills))})
    return sorted(out,key=lambda x:x["match"],reverse=True)

@app.get("/api/learning")
def learning(s:Session=Depends(db)):
    return [{"id":x.id,"title":x.title,"kind":x.kind,"provider":x.provider,"skills":parts(x.skills)} for x in s.scalars(select(LearningItem)).all()]
@app.post("/api/learning/{item_id}/enroll")
def enroll(item_id:int,u:User=Depends(role("Student")),s:Session=Depends(db)):
    if not s.get(LearningItem,item_id): raise HTTPException(404,"Learning item not found")
    if s.scalar(select(Enrollment).where(Enrollment.user_id==u.id,Enrollment.item_id==item_id)): raise HTTPException(409,"Already enrolled")
    s.add(Enrollment(user_id=u.id,item_id=item_id));s.commit();return {"ok":True,"progress":0}
@app.get("/api/learning/me")
def learning_me(u:User=Depends(role("Student")),s:Session=Depends(db)):
    rows=s.scalars(select(Enrollment).where(Enrollment.user_id==u.id)).all()
    return [{"id":e.id,"progress":e.progress,"status":e.status,"item":{"id":i.id,"title":i.title,"kind":i.kind,"provider":i.provider} if (i:=s.get(LearningItem,e.item_id)) else None} for e in rows]
@app.patch("/api/learning/{eid}")
def learning_progress(eid:int,x:ProgressIn,u:User=Depends(role("Student")),s:Session=Depends(db)):
    e=s.get(Enrollment,eid)
    if not e or e.user_id!=u.id: raise HTTPException(404,"Enrollment not found")
    e.progress=x.progress;e.status="Completed" if x.progress==100 else "In Progress";s.commit();return {"id":e.id,"progress":e.progress,"status":e.status}

@app.get("/api/portfolio")
def portfolio(u:User=Depends(role("Student")),s:Session=Depends(db)):
    return [{"id":x.id,"title":x.title,"kind":x.kind,"description":x.description,"skills":parts(x.skills),"verified":x.verified} for x in s.scalars(select(PortfolioItem).where(PortfolioItem.user_id==u.id)).all()]
@app.post("/api/portfolio",status_code=201)
def add_portfolio(x:PortfolioIn,u:User=Depends(role("Student")),s:Session=Depends(db)):
    p=PortfolioItem(user_id=u.id,title=x.title,kind=x.kind,description=x.description,skills=", ".join(x.skills));s.add(p);s.commit();s.refresh(p);return {"id":p.id,"title":p.title,"kind":p.kind,"description":p.description,"skills":parts(p.skills),"verified":p.verified}

@app.get("/api/collaborations")
def collaborations(role_name:Optional[str]=None,s:Session=Depends(db)):
    return [{"id":x.id,"title":x.title,"kind":x.kind,"provider":x.provider,"description":x.description,"target_role":x.target_role,"status":x.status} for x in s.scalars(select(Collaboration)).all() if not role_name or x.target_role in (role_name,"All")]
@app.post("/api/collaborations",status_code=201)
def add_collab(x:CollaborationIn,u:User=Depends(role("Academician","Industry")),s:Session=Depends(db)):
    c=Collaboration(title=x.title,kind=x.kind,provider=x.provider or u.organization or u.name,description=x.description,target_role=x.target_role);s.add(c)
    s.flush()
    s.add(BriefOwner(collaboration_id=c.id, user_id=u.id))
    s.commit();s.refresh(c);return {"id":c.id,"title":c.title,"kind":c.kind,"provider":c.provider,"description":c.description,"target_role":c.target_role,"status":c.status}


@app.get("/api/skill-gaps")
def skill_gaps(u:User=Depends(role("Student")),s:Session=Depends(db)):
    p=s.scalar(select(SkillProfile).where(SkillProfile.owner_id==u.id))
    profile=prof(p) if p else {"skills":[],"gaps":[]}
    have={norm(x) for x in parts(p.skills if p else "")}
    demand={}
    for o in s.scalars(select(Opportunity).where(Opportunity.status!="Closed")).all():
        for x in parts(o.skills):
            k=norm(x)
            demand[k]=demand.get(k,0)+1
    for j in s.scalars(select(MarketJob)).all():
        required=parts(j.skills) or _infer_skills(j.title+" "+j.description)
        for x in required:
            k=norm(x)
            demand[k]=demand.get(k,0)+1
    self_reported={norm(x):x for x in parts(p.gaps if p else "") if norm(x) not in have}
    for k in self_reported:
        demand.setdefault(k,0)
    gaps=sorted(((k,n) for k,n in demand.items() if k not in have),key=lambda x:(x[1],x[0]),reverse=True)
    learning=[]
    gap_keys={g[0] for g in gaps}
    for item in s.scalars(select(LearningItem)).all():
        matched=[x for x in parts(item.skills) if norm(x) in gap_keys]
        if matched: learning.append({"id":item.id,"title":item.title,"kind":item.kind,"provider":item.provider,"skills":parts(item.skills),"target_gaps":matched})
    return {"current_skills":sorted(have),"priority_gaps":[{"skill":self_reported.get(k,k),"market_demand":n,"priority":min(100,40+n*10+(10 if k in self_reported else 0)),"self_reported":k in self_reported} for k,n in gaps[:10]],"recommended_learning":learning[:10]}
@app.get("/api/analytics")
def analytics(u:User=Depends(role("Institution")),s:Session=Depends(db)):
    students=s.scalar(select(func.count(User.id)).where(User.role=="Student")) or 0; profiles=s.scalar(select(func.count(SkillProfile.id))) or 0; opportunities=s.scalar(select(func.count(Opportunity.id)).where(Opportunity.status!="Closed")) or 0; apps=s.scalar(select(func.count(Application.id))) or 0; selected=s.scalar(select(func.count(Application.id)).where(Application.status=="Selected")) or 0
    supply={};demand={}
    for p in s.scalars(select(SkillProfile)).all():
        for k in parts(p.skills): supply[k]=supply.get(k,0)+1
    for o in s.scalars(select(Opportunity)).all():
        for k in parts(o.skills): demand[k]=demand.get(k,0)+1
    return {"students":students,"profiles":profiles,"profile_completion":round(profiles/students*100) if students else 0,"open_opportunities":opportunities,"applications":apps,"selected":selected,"top_student_skills":sorted(supply.items(),key=lambda x:x[1],reverse=True)[:8],"industry_demand":sorted(demand.items(),key=lambda x:x[1],reverse=True)[:8]}
@app.get("/api/institution/reports")
def reports(u:User=Depends(role("Institution")),s:Session=Depends(db)): return {"generated_at":datetime.now(timezone.utc).isoformat(),"metrics":analytics(u,s)}


OPENAI_API_KEY=os.getenv("OPENAI_API_KEY","").strip()
EMBEDDING_MODEL=os.getenv("EMBEDDING_MODEL","text-embedding-3-small").strip()

def _embedding_text(title,description="",skills=None,location=""):
    return " | ".join([title or "", description or "", ", ".join(skills or []), location or ""]).strip()

def _create_embedding(text_value):
    if not (PGVECTOR_ENABLED and OPENAI_API_KEY):
        return None
    body=json.dumps({"model":EMBEDDING_MODEL,"input":text_value}).encode()
    req=urllib.request.Request(
        "https://api.openai.com/v1/embeddings",
        data=body,
        headers={"Authorization":f"Bearer {OPENAI_API_KEY}","Content-Type":"application/json"},
        method="POST")
    try:
        with urllib.request.urlopen(req,timeout=20) as r:
            data=json.loads(r.read().decode("utf-8"))
        return data["data"][0]["embedding"]
    except Exception as e:
        print(f"Embedding provider unavailable: {e}")
        return None

def _index_opportunity(o,s):
    if s.info.get("demo") or not PGVECTOR_ENABLED: return False
    emb=_create_embedding(_embedding_text(o.title,o.description,parts(o.skills),o.location))
    if not emb: return False
    doc=s.scalar(select(SemanticDocument).where(
        SemanticDocument.entity_type=="opportunity",
        SemanticDocument.entity_id==str(o.id)))
    if not doc:
        doc=SemanticDocument(entity_type="opportunity",entity_id=str(o.id),content=_embedding_text(o.title,o.description,parts(o.skills),o.location),embedding=emb)
        s.add(doc)
    else:
        doc.content=_embedding_text(o.title,o.description,parts(o.skills),o.location)
        doc.embedding=emb
        doc.updated_at=datetime.now(timezone.utc).isoformat()
    s.commit()
    return True

@app.get("/api/semantic-search")
def semantic_search(q:str,limit:int=10,s:Session=Depends(db)):
    limit=max(1,min(limit,30))
    if s.info.get("demo") or not (PGVECTOR_ENABLED and OPENAI_API_KEY):
        rows=list(s.scalars(select(Opportunity).where(Opportunity.status!="Closed").order_by(Opportunity.id.desc()).limit(limit)).all())
        terms={norm(x) for x in re.findall(r"[A-Za-z0-9+#.]+",q)}
        ranked=[]
        for o in rows:
            hay={norm(x) for x in [o.title,o.provider,o.location,*parts(o.skills)]}
            ranked.append((len(terms & hay),o))
        return {"enabled":False,"message":"Semantic search is ready but needs OPENAI_API_KEY and pgvector.","items":[op(o) for _,o in sorted(ranked,key=lambda x:x[0],reverse=True)]}
    emb=_create_embedding(q)
    if not emb:
        raise HTTPException(503,"Embedding provider unavailable")
    distance=SemanticDocument.embedding.cosine_distance(emb)
    rows=s.execute(select(SemanticDocument, distance.label("distance")).where(SemanticDocument.entity_type=="opportunity").order_by(distance).limit(limit)).all()
    out=[]
    for d,dist in rows:
        o=s.get(Opportunity,int(d.entity_id))
        if o and o.status!="Closed":
            similarity=max(0.0,1.0-float(dist))
            out.append({**op(o),"semantic_similarity":round(similarity*100,1)})
    return {"enabled":True,"items":out}

@app.get("/api/notifications")
def notification_list(u:User=Depends(current),s:Session=Depends(db)):
    rows=s.scalars(select(Notification).where(Notification.user_id==u.id).order_by(Notification.id.desc()).limit(50)).all()
    return [{"id":n.id,"type":n.type,"title":n.title,"message":n.message,"date":n.created_at,"is_read":n.is_read} for n in rows]

@app.patch("/api/notifications/{nid}/read")
def notification_read(nid:int,u:User=Depends(current),s:Session=Depends(db)):
    n=s.get(Notification,nid)
    if not n or n.user_id!=u.id: raise HTTPException(404,"Notification not found")
    n.is_read=True; s.commit()
    return {"ok":True,"id":n.id,"is_read":True}

@app.patch("/api/notifications/read-all")
def notification_read_all(u:User=Depends(current),s:Session=Depends(db)):
    s.query(Notification).filter(Notification.user_id==u.id,Notification.is_read==False).update({Notification.is_read:True},synchronize_session=False)
    s.commit()
    return {"ok":True}

@app.get("/api/notifications/stream")
async def notification_stream(u:User=Depends(current), session:Session=Depends(db)):
    # The bearer-only demo uses the notification list, never the production stream.
    if session.info.get("demo"):
        raise HTTPException(403, "Use the demo notification list")
    async def events():
        last_id=0
        for _ in range(20):
            with SessionLocal() as s:
                rows=s.scalars(select(Notification).where(Notification.user_id==u.id,Notification.id>last_id).order_by(Notification.id.asc()).limit(20)).all()
                for n in rows:
                    last_id=max(last_id,n.id)
                    payload=json.dumps({"id":n.id,"type":n.type,"title":n.title,"message":n.message,"date":n.created_at,"is_read":n.is_read})
                    yield f"id: {n.id}\nevent: notification\ndata: {payload}\n\n"
            yield ": keep-alive\n\n"
            await asyncio.sleep(3)
    return StreamingResponse(events(),media_type="text/event-stream",headers={"Cache-Control":"no-cache","Connection":"keep-alive","X-Accel-Buffering":"no"})

@app.post("/api/seed")
def seed(s:Session=Depends(db)):
    if not s.scalar(select(Opportunity)):
        for x in [("Software Engineering Internship","Internship","Tech Partner","Hybrid",["Python","Git","Data Structures"]),("AI/ML Live Project","Project","AI Lab Partner","Remote",["Python","NumPy","Pandas","Machine Learning"]),("Faculty Industry Training","Training","Industry Partner","Online",["Domain Expertise","Communication"]),("Campus Skill Gap Program","Training","Industry Partner","Hybrid",["Programming","Communication"])]:
            s.add(Opportunity(title=x[0],type=x[1],provider=x[2],location=x[3],skills=", ".join(x[4]),description="Industry-aligned opportunity for SkillBridge participants."))
    # Keep the student marketplace useful on a fresh deployment. These are
    # clearly labeled demo opportunities until a licensed live jobs feed is configured.
    existing_op_count=s.scalar(select(func.count(Opportunity.id))) or 0
    if existing_op_count < 120:
        tracks=[
            ("Software Engineer",["Python","Git","Data Structures"]),
            ("Frontend Developer",["JavaScript","React","HTML","CSS"]),
            ("Backend Developer",["Python","FastAPI","PostgreSQL"]),
            ("Data Analyst",["Python","Pandas","SQL","Excel"]),
            ("Data Science Intern",["Python","NumPy","Pandas","Scikit-learn"]),
            ("AI/ML Engineer",["Python","Machine Learning","NumPy","Scikit-learn"]),
            ("Cloud Engineer",["Linux","AWS","Docker","Git"]),
            ("DevOps Engineer",["Linux","Docker","CI/CD","Git"]),
            ("Cybersecurity Analyst",["Networking","Linux","Security","Python"]),
            ("QA Automation Engineer",["Python","Selenium","Testing","Git"]),
            ("Product Engineering Intern",["Programming","Problem Solving","Git"]),
            ("Business Analyst",["SQL","Excel","Communication","Problem Solving"])
        ]
        locations=["Remote - India","Hyderabad","Bengaluru","Chennai","Pune","Mumbai","Delhi NCR","Visakhapatnam","Vijayawada","Noida"]
        kinds=["Job","Internship","Apprenticeship","Project"]
        for i in range(existing_op_count,120):
            track,skills=tracks[i % len(tracks)]
            kind=kinds[i % len(kinds)]
            location=locations[i % len(locations)]
            title=f"{track} — Industry Opportunity {i+1:03d}"
            s.add(Opportunity(title=title,type=kind,provider="SkillBridge Industry Network",location=location,skills=", ".join(skills),description="Demo marketplace listing for product testing and student discovery. Configure a licensed market feed for verified external vacancies.",status="Published",owner_id=0))
    if not s.scalar(select(LearningItem)):
        for x in [("Python for Data Analysis","Course",["Python","Pandas","NumPy"]),("Practical Machine Learning","Course",["Machine Learning","Python"]),("Communication for Engineers","Workshop",["Communication"])]:
            s.add(LearningItem(title=x[0],kind=x[1],provider="SkillBridge Academy",skills=", ".join(x[2])))
    if not s.scalar(select(Collaboration)):
        for x in [("Industry Internships","Internship","Industry Network","Find structured internship opportunities.","Student"),("Live Industry Projects","Project","Industry Network","Work on real problem statements.","Student"),("Faculty FDP & Training","FDP","Industry Network","Industry-oriented faculty development.","Academician"),("Research Collaboration","Research","Innovation Network","Connect institutions and industry around research.","Academician"),("Innovation Challenges","Challenge","Industry Network","Solve real-world challenges.","All")]:
            s.add(Collaboration(title=x[0],kind=x[1],provider=x[2],description=x[3],target_role=x[4]))
    s.commit();return {"ok":True}


# Seed the demo environment automatically after the module is fully loaded.
# This keeps a fresh prototype deployment immediately usable while preserving
# any existing data.
try:
    with SessionLocal() as _startup_session:
        seed(_startup_session)
except Exception as _seed_error:
    print(f"Startup seed skipped: {_seed_error}")


class DemoEntry(BaseModel):
    role: str


def populate_demo(s, role_name, token, expires):
    """Seed four portal personas in this visitor's disposable database only."""
    def person(name, role_name, org="Riverdale Institute"):
        user = User(name=name, role=role_name, organization=org,
                    email=name.lower().replace(" ", ".")+"@example.com", password_hash="!")
        s.add(user)
        s.flush()
        return user

    student = person("Meera Rao", "Student")
    faculty = person("Anika Dev", "Academician")
    employer = person("Arjun Sen", "Industry", "Grove Systems")
    institute = person("Ishaan Shah", "Institution")
    other = person("Sam Kumar", "Student")
    third = person("Leela Das", "Student")
    required = ["Python", "SQL", "Git", "REST", "FastAPI", "PostgreSQL", "Docker", "Integration testing"]
    for owner, skills, tech, soft in [(student,required[:-1],94,95),(other,required[:4],72,80),(third,required,92,90)]:
        s.add(SkillProfile(owner_id=owner.id, technical_score=tech, soft_score=soft,
                           skills=", ".join(skills), strengths="API design, Debugging",
                           gaps=", ".join(required[len(skills):])))
    jobs = [
        ("Backend developer", "Internship", required, "Build a study planner API. Add a task endpoint, persist tasks in PostgreSQL and demonstrate a failing integration test followed by its fix."),
        ("Data analyst", "Project", ["SQL","Python","Pandas","Excel"], "Clean a set of internship records and explain your findings in a weekly dashboard."),
        ("Cloud engineer", "Job", ["Docker","AWS","Git","Linux"], "Package a service, monitor its health and document a rollback."),
        ("Frontend developer", "Internship", ["React","TypeScript","CSS","Git"], "Build an accessible search form and test it on phones and laptops."),
        ("ML engineer", "Project", ["Python","NumPy","PyTorch"], "Compare two models and report test accuracy and training cost."),
        ("QA automation", "Apprenticeship", ["Python","Playwright","Testing"], "Write browser tests for the onboarding flow and track regressions.")
    ]
    for title, kind, skills, description in jobs:
        s.add(Opportunity(title=title, type=kind, owner_id=employer.id, provider=employer.organization,
                          location="Remote · India", skills=", ".join(skills), description=description))
    s.flush()
    for who, job, status in [(student,2,"Under Review"),(other,1,"Submitted"),(third,1,"Shortlisted")]:
        s.add(Application(student_id=who.id, opportunity_id=job, status=status))
    for title, skills in [("API review clinic","Integration testing, REST"),("Data exploration","Python, Pandas"),
                          ("Cloud deployments","Docker, AWS, Linux"),("Testing interfaces","Playwright, Testing")]:
        s.add(LearningItem(title=title, kind="Workshop", provider="SkillBridge Academy", skills=skills))
    s.add(Enrollment(user_id=student.id, item_id=2, progress=60))
    s.add(PortfolioItem(user_id=student.id, title="Study planner API", kind="Project", verified=True,
                        skills="Python, FastAPI, SQL", description="Created a task planner with due dates, filters and persistent storage."))
    for title, kind, target in [("API review clinic","Class brief","Student"),("Build a test suite","Workshop","All"),
                                ("Course project evaluation","Research","Academician")]:
        brief = Collaboration(title=title, kind=kind, provider=faculty.organization,
                              target_role=target, description="Review an API change and explain which test protects the behavior.")
        s.add(brief)
        s.flush()
        s.add(BriefOwner(user_id=faculty.id, collaboration_id=brief.id))
    for who, recipient, job, text, reply in [
        (student,faculty,0,"Could you review my task creation test?","Check the saved task with a second request."),
        (other,faculty,0,"Can you check how I handle missing fields?",None),
        (employer,third,1,"Please walk me through your latest integration test.",None)
    ]:
        key = f"{who.id}:{recipient.id}:{job}:{0 if job else 1}"
        review = Review(sender_id=who.id, recipient_id=recipient.id, opportunity_id=job,
                        brief_id=0 if job else 1, initial_score=80 if reply else None,
                        subject="Backend developer" if job else "API review clinic",
                        status="In review" if reply else "Pending", thread_key=key)
        s.add(review)
        s.flush()
        s.add(ReviewMessage(review_id=review.id, author_id=who.id, body=text))
        if reply:
            s.add(ReviewMessage(review_id=review.id, author_id=recipient.id, body=reply))
    user = {u.role:u for u in [student,faculty,employer,institute]}[role_name]
    s.add(Notification(user_id=user.id, type="system", title="Welcome to the demo",
                       message="This workspace uses sample data. Changes expire with the session."))
    s.add(SessionToken(user_id=user.id, token=token, expires_at=expires))
    s.commit()
    return payload(user)


@app.post("/api/auth/demo")
def demo_login(data: DemoEntry):
    if data.role not in ROLES:
        raise HTTPException(400, "Invalid demo role")
    return demo_store.create(Base.metadata, populate_demo, data.role)


def my_briefs(s, user):
    return list(s.scalars(select(Collaboration).join(
        BriefOwner, BriefOwner.collaboration_id == Collaboration.id
    ).where(BriefOwner.user_id == user.id, Collaboration.status == "Open")))


def clinics_query():
    return (select(Collaboration, User)
            .join(BriefOwner, BriefOwner.collaboration_id == Collaboration.id)
            .join(User, User.id == BriefOwner.user_id)
            .where(User.role == "Academician", Collaboration.kind == "Class brief",
                   Collaboration.status == "Open", Collaboration.target_role.in_(["All","Student"])))


@app.get("/api/review-clinics")
def review_clinics(u: User = Depends(role("Student")), s: Session = Depends(db)):
    return [dict(id=b.id, title=b.title, mentor=m.name, description=b.description)
            for b,m in s.execute(clinics_query())]


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=1500)


class ReviewIn(MessageIn):
    student_id: Optional[int] = None
    opportunity_id: Optional[int] = None
    brief_id: Optional[int] = None


def accessible_thread(s, u, rid):
    row = s.get(Review, rid)
    if not row or u.id not in (row.sender_id, row.recipient_id):
        raise HTTPException(404, "Review not found")
    return row


def send_reply(s, u, thread, body):
    if not body.strip():
        raise HTTPException(422, "Write a message before sending.")
    if thread.status == "Completed":
        raise HTTPException(409, "Review already completed.")
    if thread.recipient_id == u.id:
        thread.status = "In review"
    other = thread.sender_id if thread.recipient_id == u.id else thread.recipient_id
    s.add(ReviewMessage(review_id=thread.id, author_id=u.id, body=body.strip()))
    s.add(Notification(user_id=other, type="review", title="Review message", message=f"{u.name} · {thread.subject}"))
    s.commit()
    return {"id":thread.id}


@app.post("/api/reviews")
def request_review(data: ReviewIn, u: User = Depends(role("Student","Industry")), s: Session = Depends(db)):
    baseline = None
    if u.role == "Industry":
        job = s.get(Opportunity, data.opportunity_id) if data.opportunity_id else None
        recipient = s.get(User, data.student_id) if data.student_id else None
        if not job or job.owner_id != u.id or job.status == "Closed" or not recipient or recipient.role != "Student":
            raise HTTPException(404, "Opportunity or candidate unavailable.")
        eligible = s.scalar(select(SkillProfile.id).where(SkillProfile.owner_id == recipient.id))
        if not eligible and not s.scalar(select(Application.id).where(
                Application.student_id == recipient.id, Application.opportunity_id == job.id)):
            raise HTTPException(404, "Candidate not found")
        subject, job_id, brief_id = job.title, job.id, 0
    else:
        pair = s.execute(clinics_query().where(Collaboration.id == data.brief_id)).first()
        if not pair:
            raise HTTPException(404, "Select an open class brief.")
        brief, recipient = pair
        subject, job_id, brief_id = brief.title, 0, brief.id
        baseline = s.scalar(select(SkillProfile.technical_score).where(SkillProfile.owner_id == u.id))
    key = f"{u.id}:{recipient.id}:{job_id}:{brief_id}"
    existing = s.scalar(select(Review).where(Review.thread_key == key))
    if existing:
        return {"id":existing.id, "existing":True}
    review = Review(sender_id=u.id, recipient_id=recipient.id, subject=subject[:180],
                    opportunity_id=job_id, brief_id=brief_id, thread_key=key, initial_score=baseline)
    s.add(review)
    s.flush()
    return send_reply(s,u,review,data.body)


@app.get("/api/reviews")
def reviews(u: User = Depends(current), s: Session = Depends(db)):
    result = []
    for row in s.scalars(select(Review).where(
            (Review.sender_id == u.id) | (Review.recipient_id == u.id)).order_by(Review.id.desc())):
        other = s.get(User, row.recipient_id if row.sender_id == u.id else row.sender_id)
        latest = s.scalar(select(ReviewMessage).where(ReviewMessage.review_id == row.id)
                          .order_by(ReviewMessage.id.desc()).limit(1))
        result.append(dict(id=row.id, subject=row.subject, status=row.status, partner=other.name,
                           partner_id=other.id, opportunity_id=row.opportunity_id, brief_id=row.brief_id,
                           last=latest.body[:110] if latest else "", date=latest.date if latest else ""))
    return sorted(result, key=lambda x:x["date"], reverse=True)


@app.get("/api/reviews/{rid}/messages")
def messages(rid:int, u:User=Depends(current), s:Session=Depends(db)):
    row = accessible_thread(s,u,rid)
    items = s.scalars(select(ReviewMessage).where(ReviewMessage.review_id == rid)
                      .order_by(ReviewMessage.id.desc()).limit(100)).all()
    return {"status":row.status, "messages":[dict(id=m.id, mine=m.author_id == u.id, body=m.body, date=m.date)
                                             for m in reversed(items)]}


@app.post("/api/reviews/{rid}/messages")
def reply(rid:int, data:MessageIn, u:User=Depends(current), s:Session=Depends(db)):
    return send_reply(s,u,accessible_thread(s,u,rid),data.body)


@app.patch("/api/reviews/{rid}/complete")
def finish_review(rid:int, u:User=Depends(role("Academician","Industry")), s:Session=Depends(db)):
    row = accessible_thread(s,u,rid)
    if row.status == "Pending":
        raise HTTPException(409,"Wait for a reply before completing a review.")
    row.status = "Completed"
    s.commit()
    return {"id":row.id, "status":row.status}


@app.get("/api/portal/metrics")
def portal_metrics(u:User=Depends(role("Academician","Industry","Institution")), s:Session=Depends(db)):
    if u.role == "Academician":
        inbox = reviews(u,s)
        # Use the earliest measured baseline per mentored student.
        baselines = {}
        for review in s.scalars(select(Review).where(
                Review.recipient_id == u.id, Review.status != "Pending").order_by(Review.id)):
            if baselines.get(review.sender_id) is None:
                baselines[review.sender_id] = review.initial_score
        changes = [p.technical_score - baselines[p.owner_id] for p in s.scalars(select(SkillProfile).where(
            SkillProfile.owner_id.in_(baselines.keys()))) if baselines[p.owner_id] is not None]
        return dict(briefs=sum(b.kind=="Class brief" for b in my_briefs(s,u)), mentored=len(baselines),
                    gain=round(sum(changes)/len(changes),1) if changes else None,
                    pending=sum(t["status"]=="Pending" for t in inbox), reviews=inbox)
    if u.role == "Industry":
        jobs = s.scalars(select(Opportunity).where(Opportunity.owner_id==u.id, Opportunity.status!="Closed")).all()
        profiles = s.scalars(select(SkillProfile)).all() if jobs else []
        pipeline = []
        matched = set()
        for job in jobs:
            high = {p.owner_id for p in profiles if score(prof(p),parts(job.skills))["match"]>=90}
            matched.update(high)
            statuses = s.scalars(select(Application.status).where(Application.opportunity_id==job.id)).all()
            requests = s.scalar(select(func.count(Review.id)).where(Review.opportunity_id==job.id))
            pipeline.append(dict(id=job.id,title=job.title,high=len(high),applicants=len(statuses),
                                 requests=requests,shortlisted=statuses.count("Shortlisted")))
        return dict(jobs=len(jobs), high=len(matched), requests=sum(x["requests"] for x in pipeline),
                    shortlisted=sum(x["shortlisted"] for x in pipeline), pipeline=pipeline)

    # Organization is self-reported. Only return aggregates, never a roster.
    org = u.organization.strip().lower()
    cohort = select(User.id).where(User.role=="Student")
    faculty = select(User.id).where(User.role=="Academician")
    if org:
        cohort = cohort.where(func.lower(func.trim(User.organization)) == org)
        faculty = faculty.where(func.lower(func.trim(User.organization)) == org)
    size = s.scalar(select(func.count()).select_from(cohort.subquery()))
    profiles = s.scalars(select(SkillProfile).where(SkillProfile.owner_id.in_(cohort))).all()
    jobs = s.scalars(select(Opportunity).where(Opportunity.owner_id != 0, Opportunity.status!="Closed")).all()
    demand, supply = {}, {}
    for job in jobs:
        for skill in set(map(norm, parts(job.skills))):
            demand[skill] = demand.get(skill,0)+1
    for profile in profiles:
        for skill in set(map(norm, parts(profile.skills))):
            supply[skill] = supply.get(skill,0)+1
    gaps = [dict(skill=k, demand=n, have=supply.get(k,0), missing=len(profiles)-supply.get(k,0))
            for k,n in demand.items()]
    gaps.sort(key=lambda x:(-x["missing"]*x["demand"],x["skill"]))
    high = sum(any(score(prof(p),parts(job.skills))["match"]>=90 for job in jobs) for p in profiles)
    applications = s.execute(select(Application.status,Opportunity.owner_id).join(
        Opportunity, Application.opportunity_id == Opportunity.id).where(
            Application.student_id.in_(cohort), Opportunity.owner_id != 0)).all()
    workshops = s.scalar(select(func.count(Collaboration.id)).join(
        BriefOwner, BriefOwner.collaboration_id==Collaboration.id).where(
            BriefOwner.user_id.in_(faculty), Collaboration.kind=="Workshop", Collaboration.status=="Open"))
    return dict(cohort=u.organization.strip() or "All institutions", students=size, profiles=len(profiles),
                readiness=round(100*high/len(profiles)) if profiles and jobs else None,
                top_gap=gaps[0]["skill"] if gaps and gaps[0]["missing"] else None, gaps=gaps,
                partners=len(set(owner for _,owner in applications)), workshops=workshops,
                applications=len(applications), selected=sum(status=="Selected" for status,_ in applications))
