"""Run against an applied checkout. Uses a fresh SQLite DB and loopback only."""
import os, sys, subprocess, time, tempfile, socket
from pathlib import Path
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / 'backend'
font_path = os.environ.get('INTER_FILES')
roles = ['Student','Academician','Industry','Institution']
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
class Preview(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):
        super().__init__(*a,directory=str(ROOT),**kw)
    def do_GET(self):
        if self.path not in ['/','/index.html','/landing.js','/landing.css','/styles.css','/api.js','/app.js','/market.js','/enhancements.js','/career.js']:
            return self.send_error(404)
        return super().do_GET()
    def log_message(self,*args): pass
http = ThreadingHTTPServer(('127.0.0.1',0),Preview)
url = 'http://127.0.0.1:'+str(http.server_port)+'/'
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port = str(sock.getsockname()[1])
api = 'http://127.0.0.1:'+port+'/api'
def start():
    Thread(target=http.serve_forever,daemon=True).start()
    with tempfile.TemporaryDirectory() as tmp:
        env = dict(os.environ, DATABASE_URL='sqlite:///'+(Path(tmp)/'review.db').as_posix(),
                   FRONTEND_ORIGIN=url[:-1], OPENAI_API_KEY='', ADZUNA_APP_KEY='', ADZUNA_APP_ID='')
        server = subprocess.Popen([sys.executable,'-m','uvicorn','main:app','--host','127.0.0.1','--port',port,'--log-level','error'],cwd=API,env=env)
        try:
            for _ in range(150):
                assert server.poll() is None, 'Local API exited. Check the backend requirements and local port.'
                try:
                    with build_opener(ProxyHandler({})).open(api+'/health',timeout=1) as resp:
                        if resp.status==200: break
                except OSError: time.sleep(.1)
            else: raise RuntimeError('Local API timeout')
            with sync_playwright() as pw:
                opts = {}
                if os.environ.get('CHROME_BIN'):
                    opts.update(executable_path=os.environ['CHROME_BIN'],args=['--disable-gpu','--disable-software-rasterizer','--no-zygote','--single-process'])
                b=pw.chromium.launch(**opts)
                try: run(b)
                finally: b.close()
        finally:
            http.shutdown()
            http.server_close()
            server.terminate()
            server.wait(timeout=10)
def run(browser):
    print('Browser',browser.version)
    errors=[]
    p=browser.new_page(viewport={'width':375,'height':812})
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(5000)
    def handler(r):
        x=r.request.url
        if x.startswith(api+'/'):
            return r.continue_()
        if x.startswith(url): return r.continue_()
        if 'fonts.googleapis' in x:
            css=''.join(f"@font-face{{font-family:Inter;src:url('https://fonts.test/{i}.woff2');font-weight:{i};}}" for i in (400,500,600,700,800)) if font_path else ''
            return r.fulfill(body=css,content_type='text/css')
        if 'fonts.test' in x and font_path:
            file='inter-latin-'+x.split('/')[-1][:3]+'-normal.woff2'
            return r.fulfill(path=str(Path(font_path)/file),headers={'Access-Control-Allow-Origin':'*'},content_type='font/woff2')
        r.abort()
    p.route('**/*',handler)
    p.add_init_script(f'window.SKILLBRIDGE_API = "{api}";')
    p.goto(url)
    p.evaluate('document.fonts.ready')
    p.on("pageerror",lambda e:print("Browser exception:",e))
    p.on("response",lambda r:print(r.status, r.url) if r.status>=400 and not r.url.endswith('auth/me') else None)
    p.set_default_timeout(4500)
    p.emulate_media(reduced_motion=os.environ.get('MOTION','no-preference'))
    def snap(name):
        if os.getenv("SHOTS"):
            p.screenshot(path=os.path.join(os.environ["SHOTS"],name+".png"))
    def ready():
        p.wait_for_selector('#content[aria-busy=false]')
        assert not p.locator('#content .empty [data-act=retry]').count(),p.locator('#content').inner_text()
    def visit(title):
        if p.viewport_size['width']<=900:
            p.locator('#openMenu').click()
        p.locator('#sideNav button[data-go="'+title+'"]').click()
        ready()
    def check():
        dims=p.evaluate('''() => [innerWidth,document.documentElement.scrollWidth, ...[...document.querySelectorAll("#content .card,#content input,#content button")].filter(el=>el.offsetWidth && !el.closest(".scroll-table,.pills") && el.getBoundingClientRect().right >innerWidth+1).map(el=>el.outerHTML.slice(0,120))]''')
        assert dims[0]==dims[1] and len(dims)==2,(role,page,dims)
    for role in roles:
        p.set_viewport_size({"width":1366,"height":890})
        p.locator('.sb-account [data-login]').click()
        if role=="Student":snap('login')
        p.locator('[data-demo='+role+']').click()
        expect(p.locator('#userRole')).to_have_text(role)
        ready()
        snap(role)
        assert p.locator('.metric').count()==4
        titles=p.locator('#sideNav button').evaluate_all('els=>els.map(el=>el.dataset.go)')
        for page in titles:
            visit(page)
            print('Loaded',role,page)
            if page in ("Dashboard","Opportunities","Candidates","Skill Assessment","Recommendations","Learning","Skill Gap Analytics"):
                snap(role+page.replace(' ',''))
            for w in [320,390,768,1024,1366]:
                p.set_viewport_size({'width':w,'height':844})
                check()
                if w==390 and page in ("Dashboard","Opportunities","Candidates","Reports"):snap(role+page+"390")
        if role=="Student":
            visit("Dashboard")
            expect(p.locator('.ring strong')).to_have_text("92%")
            p.locator('.callout [data-focus]').click()
            ready()
            expect(p.locator('#content')).to_contain_text("API review clinic")
            p.locator('[data-act=enroll]').click()
            p.locator('.progress-form input').fill("80")
            p.locator('[data-act=progress]').click()
            expect(p.locator('.bar')).to_contain_text("80%")
            p.set_viewport_size({"width":375,"height":812})
            visit("Opportunities")
            assert p.locator('.pills').evaluate('el=>el.scrollWidth>el.clientWidth')
            card=p.locator('.listing').last
            card.scroll_into_view_if_needed()
            offset=p.evaluate('window.scrollY')
            card.locator('button').click()
            expect(p.locator('#sheet')).to_be_visible()
            assert p.locator('#sheet').bounding_box()['width']==375
            p.keyboard.press("Escape")
            expect(p.locator('#sheet')).not_to_be_visible()
            assert abs(p.evaluate('window.scrollY')-offset)<2
            p.locator('#marketQ').fill("nothing-here")
            p.locator('#resetMarket').click()
            p.locator('[data-filter="90%+ Match"]').click()
            expect(p.locator('.listing')).to_have_count(1)
            p.locator('.listing').click()
            snap("details")
            p.locator('#sheet [data-act=apply]').click()
            expect(p.locator('#sheet')).not_to_be_visible()
            p.set_viewport_size({"width":1366,"height":890})
            visit("Applications")
            expect(p.locator('table')).to_contain_text("Backend developer")
            visit("Portfolio")
            p.locator('[data-act=project]').click()
            p.locator('[name=title]').fill("Evidence test")
            p.locator('#projectForm [name=description]').fill("My test <b>example</b>")
            p.locator('#projectForm button').click()
            expect(p.locator('#content')).to_contain_text("Evidence test")
            p.emulate_media(media="print")
            assert not p.locator("#sidebar").is_visible()
            assert len(p.pdf())>2000
            p.emulate_media(media="screen")
            visit('Skill Assessment')
            p.locator('#skills').fill('SQL, Python, Git')
            p.locator('#interests').fill('Backend')
            p.locator('#assessmentSubmit').click()
            expect(p.locator('.ring')).to_be_visible()
            expect(p.locator('.factors')).to_contain_text('Career interests')
        if role!="Student":
            visit("Dashboard")
            with p.expect_download() as d:
                p.locator('[data-act=csv]').click()
            data=d.value.path().read_text(encoding='utf-8-sig')
            assert len(data)>60 and ',' in data
        if role=="Industry":
            visit("Candidates")
            p.locator('#candidateOpportunity').select_option(label="Backend developer")
            ready()
            p.locator('select[data-status]').first.select_option("Interview")
            expect(p.locator("tbody tr").first.locator("td").nth(2)).to_have_text("Interview")
            p.locator('.listing:has-text("Meera") button').click()
            p.locator('#requestForm button').click()
            expect(p.locator('#messages')).to_contain_text('walk me through')
            p.locator('#closeSheet').click()
            visit('Post Opportunity')
            for name in ('title','skills','location','description'):
                p.locator('#jobForm [name='+name+']').fill('Test opportunity')
            p.locator('#jobForm button').click()
            expect(p.locator('#candidateOpportunity option:checked')).to_have_text("Test opportunity")
        if role=="Academician":
            visit("Reviews")
            p.locator('[data-act=chat]').first.click()
            p.locator('#replyBox').fill("Test reply")
            p.locator('#replyForm button').click()
            expect(p.locator('#messages')).to_contain_text('Test reply')
            snap('chat')
            p.locator('[data-act=complete]').click()
            expect(p.locator('#content')).to_contain_text('Completed')
        p.set_viewport_size({"width":375,"height":700})
        p.locator("#openMenu").click()
        snap('menu')
        p.keyboard.press("Shift+Tab")
        expect(p.locator('#signOut')).to_be_focused()
        p.keyboard.press("Tab")
        expect(p.locator('#closeMenu')).to_be_focused()
        p.keyboard.press("Escape")
        expect(p.locator('#openMenu')).to_have_attribute('aria-expanded','false')
        p.locator("#openMenu").click()
        p.locator("#signOut").click()
        expect(p.locator("#landing")).to_be_visible()
        print(role,'workflow passed')
    assert not errors,errors
if __name__=="__main__": start()
