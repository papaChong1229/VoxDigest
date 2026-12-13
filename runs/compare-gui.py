import sys, json, zipfile, re
from pathlib import Path
from xml.etree import ElementTree as ET

base = Path('data/gui-check')
name = sys.argv[1]
data = json.loads((base / (name+'.json')).read_text(encoding='utf8'))
notes = data['result']['items']
with zipfile.ZipFile(next(base.glob('*'+name.split('-')[0]+'*.docx'))) as archive:
    root = ET.fromstring(archive.read('word/document.xml'))
paras = [''.join(t.text or '' for t in p.findall('.//{*}t')) for p in root.findall('.//{*}p')]
reference = '\n'.join(paras)
print('sections',data['result'].get('sectional',False),'items',len(notes),'duration',data.get('duration'))
print('rows',len(data['rows']),'unknown',sum(x['speaker']=='未辨識' for x in data['rows']))
print('notes',[(n['kind'],n['text'][:70],len(n['sources'])) for n in notes][:14])
print('reference headings', [p[:48] for p in paras if re.match(r'^(?:[一二三四五六七八九十]+[、.]|[0-9]+[.、]|[A-Z][.、])',p)][:18])
print('reference sample',reference[220:520])
