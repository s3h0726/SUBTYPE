import sys,tempfile,os,shutil,json
from pathlib import Path
sys.path.insert(0,str(Path.cwd()))
import subtype_route_builder as b
os.environ['CHROME_BIN']=shutil.which('google-chrome') or shutil.which('chromium') or ''
e=Path('evidence')
e.mkdir(exist_ok=True)
s=b.Source('.',lambda m,p=None: print(m) if not m.startswith('원본 ') or p%10==0 else None)
assert len(s.extra)==225
with tempfile.TemporaryDirectory() as td:
    tmp=Path(td)/'등록 시험'
    tmp.mkdir()
    rid=s.extra[0]['id']
    out=s.reverse([rid,s.extra[1]['id']],tmp/'reverse')
    first=b.readfiles([out/'TEMPLATES'/(rid+'.json')])[0]
    assert first==s.route(rid)
    print('reverse',first['line'],len(b.journeys(first)))
    shutil.copy(out/'dependencies.json',e/'reverse.json')
    src=s.route('kr-bus-seoul-100000024')
    r=b.clone(src,'kr-bus-builder-test-99999')
    r.update(routeNumber='99999',originalRouteNumber='99999',line={'ko':'시험 전용 99999번'},operatorId='kr-builder-test',operator={'ko':'시험교통'},color='#227799')
    print('test only, no publication')
    out=b.build(s,[r],tmp/'result',browser=True,archive=True,diff=True)
    shutil.copytree(out/'REPORT',e/'REPORT')
    b.verify_folder(out,Path.cwd())
    index=json.loads((out/'PATCH'/b.IDX).read_bytes())
    assert len(index['routes'])==len(s.index['routes'])+1
    assert index['routes'][:-1]==s.index['routes']
    assert b.decode(json.loads((out/'PATCH'/b.jsfile(r['id'])).read_bytes()))['verifiedJourneys']==r['verifiedJourneys']
    b.run(['git','apply','--check',str(out/'changes.diff')],Path.cwd())
    assert not (b.build(s,[src],tmp/'skip')/'PATCH').exists()
    replay=tmp/'replay'
    for n in b.READ:
        patched=out/'PATCH'/n
        b.save(replay/n,patched.read_bytes() if patched.exists() else s.get(n))
    merged=b.Source(replay)
    assert r['id'] in merged.rows
    merged.inventory=s.inventory
    assert not (b.build(merged,[r],tmp/'skip-replay')/'PATCH').exists()
    print('PASS merged catalog reload and replay')
    if hasattr(b,'App'):
        app=b.App()
        app.update()
        app.destroy()
    print('PASS incremental')
    rail=s.route('kr-rail-urban-8247017')
    print('rail',rail['line'],list(rail),len(b.journeys(rail)))
    rt=b.clone(rail,'kr-rail-builder-test-99999')
    rt.update(line={'ko':'시험 도시철도선'},color='#229944')
    railout=b.build(s,[rt,r],tmp/'multiple',browser=True)
    shutil.copytree(railout/'REPORT',e/'MULTIPLE')
    print('PASS bulk bus + rail')
    del merged,index
    zipfile=tmp/'저장소 시험.zip'
    with b.zipfile.ZipFile(zipfile,'w') as f:
        f.comment=s.rev.encode()
        for n in b.READ+[s.rows[rid]['lazySource']]:
            f.writestr('SUBTYPE-main/'+n,s.get(n))
    zs=b.Source(zipfile)
    assert zs.rev==s.rev and zs.route(rid)==first
    zs.snapshot(tmp/'분석.srb')
    zs.zip.close()
    again=b.Source(tmp/'분석.srb')
    assert again.fingerprint==s.fingerprint
    again.zip.close()
    del zs,again
    print('PASS ZIP & analysis snapshot')
    for file in (out/'PATCH').rglob('*'):
        if file.is_file(): b.save(replay/file.relative_to(out/'PATCH'),file.read_bytes())
    restored=b.verify_folder(out,replay,tmp/'복원')
    assert (restored/b.IDX).read_bytes()==s.get(b.IDX)
    b.save(replay/b.JS,'changed')
    try:b.verify_folder(out,replay,tmp/'복원2')
    except ValueError:pass
    else:raise AssertionError('hash guard')
    print('PASS backup & wrong target guard')
    try:
        rebuilt=b.build(s,[r],tmp/'full',full=True)
    except ValueError as err:
        shutil.copytree(tmp/'full'/'REPORT',e/'FULL')
        if '기존 공개 운행계통 변경 차단' not in str(err): raise
        print(b.run(['node','--max-old-space-size=12288','route-builder-tests/compare.cjs'],Path.cwd()))
        delta=json.loads((e/'baseline.json').read_bytes())
        assert any(j[1] in str(err) for j in delta['bad']+delta['onlyOrder'])
        print('WARNING full build blocked by baseline drift')
        base=tmp/'main-baseline'
        base.mkdir()
        try:b.compile_stage(s,base,{},True)
        except ValueError as baseline:
            blocked='기존 공개 운행계통 변경 차단: kr-continuity-pattern-6fea20bc74e51eaa'
            assert blocked in str(baseline) and blocked in str(err)
            print('::warning::Full official rebuild FAILED on original main and with fixture - '+blocked)
            assert not (tmp/'full'/'PATCH').exists()
            print('PASS protection against overwrite. Full rebuild remains FAILED.')
        else:raise AssertionError('new regression in full build')
    else:
        shutil.copytree(rebuilt/'REPORT',e/'FULL')
        print('PASS full')
