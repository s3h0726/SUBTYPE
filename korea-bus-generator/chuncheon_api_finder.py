import urllib.request, re, json
from pathlib import Path
from urllib.parse import urljoin
BASE='https://ccbus.chuncheon.go.kr/'
START='webjars/rbs-plugin-main/0.9.33/0.b1ad4888ad438754a975.js'
results={}
for path in [START,'js/vendor.e9120ff65c24a3009927.js','']:
    try:
        req=urllib.request.Request(urljoin(BASE,path),headers={'User-Agent':'Mozilla/5.0','Referer':BASE})
        with urllib.request.urlopen(req,timeout=25) as r: s=r.read().decode('utf-8',errors='replace')
        matches=[]
        for m in re.finditer(r'(?i)(?:route/section|routeStation|stationOrder|routeNode|requestLoadRoute|operation/routes|operation/stations)',s):
            matches.append(s[max(0,m.start()-160):m.end()+220])
        results[path]={'matches':list(dict.fromkeys(matches))}
        print(path or 'homepage',len(matches),'matches')
    except Exception as e:
        results[path]={'error':str(e)}; print(path,e)
out=Path(__file__).with_name('chuncheon_api_report.json'); out.write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8'); print(out)
