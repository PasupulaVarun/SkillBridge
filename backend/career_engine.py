"""SkillBridge explainable career intelligence and resume text extraction."""
import io,re,zipfile
from xml.etree import ElementTree as ET
CAREER_PATHS={
"AI/ML Engineer":{"summary":"Build, evaluate and deploy data-driven machine learning systems.","skills":["Python","NumPy","Pandas","Statistics","SQL","Machine Learning","Scikit-learn","Deep Learning","PyTorch","Git"],"stages":[["Python","SQL","Git"],["NumPy","Pandas","Statistics"],["Machine Learning","Scikit-learn"],["Deep Learning","PyTorch"],["FastAPI","Docker","Model Deployment"]]},
"Data Analyst":{"summary":"Transform data into analysis, dashboards and business decisions.","skills":["Excel","SQL","Python","Pandas","Statistics","Power BI","Data Visualization"],"stages":[["Excel","SQL"],["Python","Pandas"],["Statistics","Data Visualization"],["Power BI"],["A/B Testing","Business Communication"]]},
"Full-Stack Developer":{"summary":"Build and maintain complete web applications.","skills":["HTML","CSS","JavaScript","React","Node.js","SQL","Git","REST APIs","Docker"],"stages":[["HTML","CSS","JavaScript"],["React"],["Node.js","REST APIs"],["SQL","Git"],["Docker","Testing"]]},
"Cybersecurity Analyst":{"summary":"Investigate threats and strengthen systems and networks.","skills":["Linux","Networking","Python","Cybersecurity","SQL","Cloud Security","Git"],"stages":[["Networking","Linux"],["Python","Git"],["Cybersecurity"],["Cloud Security"],["Incident Response","Security Testing"]]},
"Cloud/DevOps Engineer":{"summary":"Automate infrastructure, deployment and cloud operations.","skills":["Linux","Networking","Git","Docker","AWS","CI/CD","Kubernetes","Python"],"stages":[["Linux","Networking","Git"],["Python"],["Docker"],["AWS","CI/CD"],["Kubernetes","Monitoring"]]}}
VOCAB=sorted({x for p in CAREER_PATHS.values() for x in p["skills"]}|set("Java C C++ TypeScript Next.js FastAPI Django Flask PostgreSQL MongoDB Azure TensorFlow NLP Matplotlib Communication Problem-Solving Algorithms OOP REST-APIs A/B-Testing Model-Deployment Testing Monitoring Incident-Response".split()),key=len,reverse=True)
ALIASES={"ml":"Machine Learning","sklearn":"Scikit-learn","powerbi":"Power BI","js":"JavaScript","postgres":"PostgreSQL","reactjs":"React","node":"Node.js"}
def norm(x):return re.sub(r"[^a-z0-9+#.]","",str(x or "").lower())
def infer_skills(text):
 h=" "+re.sub(r"[^a-z0-9+#.]"," ",str(text or "").lower())+" ";found=[]
 for skill in VOCAB:
  if re.search(r"(?<![a-z0-9])"+re.escape(skill.lower())+r"(?![a-z0-9])",h) and skill not in found:found.append(skill)
 for alias,canonical in ALIASES.items():
  if re.search(r"(?<![a-z0-9])"+re.escape(alias)+r"(?![a-z0-9])",h) and canonical not in found:found.append(canonical)
 return found
def extract_resume_text(filename,raw):
 if filename.endswith(".txt"):
  try:return raw.decode("utf-8-sig")
  except UnicodeDecodeError:raise ValueError("Text resume must be UTF-8 encoded.")
 if filename.endswith(".docx"):
  try:
   with zipfile.ZipFile(io.BytesIO(raw)) as z:
    doc=z.getinfo("word/document.xml")
    if doc.file_size>8*1024*1024: raise ValueError("Resume document is too large")
    root=ET.fromstring(z.read(doc))
   return " ".join(x.text or "" for x in root.iter() if x.tag.endswith("}t"))
  except Exception:raise ValueError("Could not read this DOCX. Re-save it and try again.")
 if filename.endswith(".pdf"):
  try:
   from pypdf import PdfReader
   reader=PdfReader(io.BytesIO(raw))
   if reader.is_encrypted:raise ValueError("Password-protected PDFs are not supported.")
   return "\n".join(p.extract_text() or "" for p in reader.pages[:12])
  except ValueError:raise
  except Exception:raise ValueError("Could not extract text from this PDF. Try a text-based PDF.")
 raise ValueError("Upload a PDF, DOCX or TXT resume.")
def analyze_resume_text(text,profile,target_text=""):
 found=infer_skills(text);current=profile.get("skills",[]) or [];target=infer_skills(target_text)
 have={norm(x) for x in found};profile_set={norm(x) for x in current};missing=[x for x in target if norm(x) not in have]
 suggestions=[]
 checks=[(r"\b(project|projects)\b","Add a projects section with the problem, your contribution and measurable outcome."),(r"\b(internship|experience|employment)\b","Include relevant practical experience where applicable."),(r"\b(education|degree|university|college)\b","Make your education details easy to find."),(r"\b(github|portfolio|linkedin)\b","Add working GitHub or portfolio links if available.")]
 for pattern,message in checks:
  if not re.search(pattern,text,re.I):suggestions.append(message)
 if missing:suggestions.append("Only add these target skills after you can demonstrate them: "+", ".join(missing[:8])+".")
 return {"extracted_skills":found,"profile_skill_overlap":[x for x in current if norm(x) in have],"new_skills_to_review":[x for x in found if norm(x) not in profile_set],"target_role_skills":target,"missing_target_skills":missing,"resume_skill_coverage":round(sum(norm(x) in have for x in target)/max(1,len(target))*100) if target else None,"profile_consistency":round(sum(norm(x) in have for x in current)/max(1,len(profile_set))*100) if profile_set else None,"suggestions":suggestions,"analysis_method":"NLP skill-vocabulary extraction and explainable rule-based checks; not generative-AI review.","word_count":len(re.findall(r"\b\w+\b",text))}
def build_career_intelligence(profile,gaps,learning,portfolio,practice,target_role=None):
 ranked=[];have={norm(x) for x in profile.get("skills",[])}
 interests=" ".join(profile.get("interests",[])).lower()
 for name,path in CAREER_PATHS.items():
  cov=round(sum(norm(x) in have for x in path["skills"])/len(path["skills"])*100)
  bonus=20 if name.lower().split()[0] in interests else 0
  ranked.append({"role":name,"summary":path["summary"],"match":min(100,round(cov*.8+bonus)),"skill_coverage":cov,"matched_skills":[x for x in path["skills"] if norm(x) in have],"missing_skills":[x for x in path["skills"] if norm(x) not in have],"required_skills":path["skills"]})
 ranked.sort(key=lambda x:(x["match"],x["skill_coverage"]),reverse=True)
 selected=target_role if target_role in CAREER_PATHS else (ranked[0]["role"] if ranked else "AI/ML Engineer")
 path=CAREER_PATHS[selected];priority={norm(x["skill"]):x for x in gaps.get("priority_gaps",[])};roadmap=[]
 for i,stage in enumerate(path["stages"],1):
  tasks=[{"skill":sk,"status":"Have skill" if norm(sk) in have else "Needs learning","priority":priority.get(norm(sk),{}).get("priority",45),"market_demand":priority.get(norm(sk),{}).get("market_demand",0)} for sk in stage]
  roadmap.append({"stage":i,"title":["Foundations","Core skills","Applied practice","Specialization","Portfolio & deployment"][i-1],"skills":tasks,"completed":all(t["status"]=="Have skill" for t in tasks)})
 required=path["skills"];coverage=sum(norm(x) in have for x in required)/len(required)*100
 lscore=sum(max(0,min(100,int(x.get("progress",0)))) for x in learning)/len(learning) if learning else 0
 pscore=min(100,len(portfolio)*25);iscore=sum(int(x.get("rating",0))*20 for x in practice)/len(practice) if practice else 0
 profscore=min(100,(20 if profile.get("skills") else 0)+(20 if profile.get("interests") else 0)+min(30,float(profile.get("technical_score",0))*.3)+min(30,float(profile.get("soft_score",0))*.3))
 ready=round(profscore*.2+coverage*.35+lscore*.15+pscore*.15+iscore*.15)
 return {"recommended_paths":ranked,"target_role":selected,"target_summary":path["summary"],"required_skills":required,"matched_skills":[x for x in required if norm(x) in have],"missing_skills":[x for x in required if norm(x) not in have],"roadmap":roadmap,"priority_gaps":gaps.get("priority_gaps",[])[:8],"readiness":{"score":ready,"label":"Career readiness estimate","dimensions":[{"name":"Profile completeness","score":round(profscore),"weight":20},{"name":"Target skill coverage","score":round(coverage),"weight":35},{"name":"Learning progress","score":round(lscore),"weight":15},{"name":"Portfolio evidence","score":round(pscore),"weight":15},{"name":"Interview practice","score":round(iscore),"weight":15}],"disclaimer":"An indicative progress score, not a hiring probability or guarantee."},"learning_matches":gaps.get("recommended_learning",[])[:8],"learning_progress":learning[:8],"portfolio_count":len(portfolio),"practice_count":len(practice)}
def build_interview_questions(role,gaps,known):
 qs=[]
 for gap in gaps[:6]:
  skill=gap.get("skill","")
  qs.append({"skill":skill,"type":"skill_gap","question":f"Explain the core concepts of {skill} and describe a practical example of how you would use it in a project.","what_to_cover":["Define the concept clearly","Explain when and why it is used","Give a practical example","Mention one limitation or trade-off"],"difficulty":"Foundational"})
 qs.extend([{"skill":"Problem solving","type":"behavioral","question":f"Describe a challenging problem you solved while preparing for a {role} role.","what_to_cover":["Context and constraints","Your reasoning","Your contribution","Result and learning"],"difficulty":"Intermediate"},{"skill":"Project explanation","type":"project","question":"Walk through one project: architecture, your contribution, a technical decision and how you tested the result.","what_to_cover":["Problem statement","Architecture and tools","Trade-offs","Testing and outcome"],"difficulty":"Intermediate"}])
 return qs[:8]
