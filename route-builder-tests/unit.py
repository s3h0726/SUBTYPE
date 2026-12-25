import json, sys, tempfile, csv, io
from pathlib import Path
sys.path.insert(0,str(Path.cwd()))
import subtype_route_builder as b
app=b.App()
app.update()
app.form()
app.update()
app.destroy()
with tempfile.TemporaryDirectory() as td:
    p=Path(td)/'양식 확인'
    b.forms(p)
    rows=[]
    for order in (1,2):
        row=dict(b.DEFAULT,id='kr-builder-test',regionId='seoul',regionKo='서울',number='900',line='시험선',operatorId='test',operator='시험운수',categoryKo='시내버스',url='https://github.com/s3h0726/SUBTYPE',license='test only',date='2026-01-01',journey='test-fwd',trip='test',order=str(order),stopId=str(order),ko='동명',lat='37.5',lon=str(127+order/1000),path='[[37.5,127.001],[37.5,127.002]]' if order==1 else '')
        rows.append(row)
    a=b.fromrows(rows)
    b.validate(a[0])
    assert len({s['id'] for s in a[0]['stations']})==2
    for name in ['tmp.json','tmp.xml','tmp.csv']:
        f=p/name
        if name.endswith('json'): b.save(f,b.enc(rows))
        elif name.endswith('xml'):
            b.save(f,'<data>'+''.join('<row>'+''.join(f'<{k}>{v}</{k}>' for k,v in row.items())+'</row>' for row in rows)+'</data>')
        else: b.save(f,b.csvbytes([b.FIELDS]+[list(row.values()) for row in rows]))
        assert b.readfiles([f])==a
    rows[1]['order']='1'
    try:b.fromrows(rows)
    except ValueError:pass
    else:raise AssertionError('duplicate order')
    print('PASS GUI/Unicode/CSV/XML/JSON/duplicate sequence')
