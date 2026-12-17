"""Extract only files listed in the initialized workspace, without writing to originals."""
import datetime
import json
import os
from pathlib import Path
import posixpath
import re
import sys
import tempfile
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile
sys.dont_write_bytecode = True
from pdf_evidence import prepare_pdf

LIMIT = 100 * 1024 * 1024

def store(file, value):
    file.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix='extract-', suffix='.part', dir=file.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as out:
            json.dump(value, out, ensure_ascii=False, indent=2)
            out.write('\n')
        os.replace(tmp, file)
    finally:
        Path(tmp).unlink(missing_ok=True)

def read(file):
    return json.loads(file.read_text(encoding='utf-8-sig'))

def slides(src):
    # The presentation manifest defines slide order, independent of XML filenames.
    presentation = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
    office = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
    drawing = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
    with ZipFile(src) as package:
        total = 0

        def xml(member):
            nonlocal total
            info = package.getinfo(member)
            total += info.file_size
            if info.file_size > 8 * 1024 * 1024 or total > LIMIT:
                raise ValueError('PPTX 文字内容超过提取上限，请按章节拆分。')
            return ET.fromstring(package.read(info))

        deck = xml('ppt/presentation.xml')
        relationships = xml('ppt/_rels/presentation.xml.rels')
        targets = {row.get('Id'): row.get('Target') for row in relationships
                   if row.get('Type', '').endswith('/slide') and row.get('TargetMode') != 'External'}
        rows = []
        for index, item in enumerate(deck.findall(f'{presentation}sldIdLst/{presentation}sldId'), 1):
            target = targets.get(item.get(office + 'id'), '')
            member = posixpath.normpath(target.lstrip('/') if target.startswith('/') else 'ppt/' + target)
            if not member.startswith('ppt/slides/') or not member.endswith('.xml'):
                raise ValueError(f'第 {index} 张的 PPTX 内部定位无效。')
            slide = xml(member)
            lines = [''.join(node.text or '' for node in paragraph.iter(drawing + 't')).strip()
                     for paragraph in slide.iter(drawing + 'p')]
            rows.append({'loc': str(index), 'text': '\n'.join(line for line in lines if line)})
        return rows


def lab_report_zip(src):
    root = '实验报告材料/'
    manifest = root + '实验记录.json'
    try:
        with ZipFile(src) as archive:
            files = {}
            for member in archive.infolist():
                if member.is_dir():
                    continue
                name = member.filename
                if (not name.startswith(root) or any(part in ('', '.', '..') for part in name.split('/'))
                        or any(char in name for char in '\\:\x00') or name in files):
                    raise ValueError('实验报告材料 ZIP 含有无效或重复路径。')
                files[name] = member
            notes = [name for name in files if len(name.split('/')) == 4 and name.endswith('/结果.md')]
            if manifest not in files and not notes:
                raise ValueError('ZIP 未找到实验记录.json 或步骤结果.md，请提供实验指导网页导出的报告材料。')
            if manifest in files:
                if files[manifest].file_size > LIMIT:
                    raise ValueError('实验记录.json 超过可读取大小。')
                record = json.loads(archive.read(files[manifest]).decode('utf-8-sig'))
                if not isinstance(record, dict) or record.get('kind') != 'lab-results' or record.get('schemaVersion') != 1:
                    raise ValueError('实验记录.json 的类型或版本不受支持。')
            data = [name for name in files if len(name.split('/')) == 5 and '/附件/' in name
                    and Path(name).suffix.lower() in ('.csv', '.tsv', '.txt', '.log', '.json')]
            rows = []
            bytes_left = LIMIT
            for name in ([manifest] if manifest in files else []) + notes + data:
                member = files[name]
                if member.file_size > bytes_left:
                    raise ValueError('ZIP 内的实验文字超过提取上限，请分批提供。')
                bytes_left -= member.file_size
                try:
                    lines = archive.read(member).decode('utf-8-sig').splitlines()
                except UnicodeDecodeError:
                    if name not in data:
                        raise
                    continue
                rows.extend({'loc': f'{name[len(root):]}:{line}', 'text': value}
                            for line, value in enumerate(lines, 1) if value.strip())
    except BadZipFile as error:
        raise ValueError('实验报告材料 ZIP 无法读取，请重新导出。') from error
    return 'lab-report-zip', rows, '位置为 ZIP 内相对路径和行号；图片、工作簿及非 UTF-8 附件需另按原件核对。'


def extract(src, key=None, work=None):
    suffix = src.suffix.lower()
    if src.stat().st_size > LIMIT:
        raise ValueError('文件超过 100 MB，请提供相关章节的单独文件。')
    if suffix == '.pdf':
        try:
            rows = prepare_pdf(src,key,work,store,read)
        except ImportError as error:
            raise ValueError('PDF 双路提取需要本地 PyMuPDF 和 Pillow；请确认工具可用或提供可读替代材料。') from error
        return 'pdf',rows,'逐页保留原文字层；图文页同时生成拼图、原页图和 Windows OCR 结果。尚未人工或 AI 复核。'
    if suffix == '.docx':
        try:
            from docx import Document
            from docx.text.paragraph import Paragraph
            from docx.table import Table
        except ImportError:
            raise ValueError('此环境没有 python-docx，请提供可读文本，或由宿主用已获准的文档工具提取。')
        doc=Document(src)
        rows=[]
        pi=0
        ti=0
        for elem in doc.element.body:
            if elem.tag.endswith('}p'):
                value=Paragraph(elem, doc).text.strip()
                if value:
                    pi+=1
                    rows.append({'loc':f'P{pi}', 'text':value})
            elif elem.tag.endswith('}tbl'):
                ti+=1
                for ri,row in enumerate(Table(elem,doc).rows,1):
                    value=' | '.join(c.text.strip() for c in row.cells)
                    rows.append({'loc':f'T{ti}R{ri}','text':value if value.strip(' |') else ''})
        return 'docx',rows,'读取正文非空段落和表格行；文本框、页眉、图和公式不在文本检查范围内。'
    if suffix == '.pptx':
        try:
            rows = slides(src)
        except (BadZipFile, KeyError, ET.ParseError) as error:
            raise ValueError('PPTX 文件结构无法读取，请另存为 PDF 后重试。') from error
        return 'slides',rows,'按放映顺序读取原幻灯片文字；图、公式与图表须另外对照原件。'
    if suffix == '.zip':
        return lab_report_zip(src)
    if suffix in ('.txt','.md','.csv','.json'):
        rows=[{'loc':str(i),'text':t} for i,t in enumerate(src.read_text(encoding='utf-8-sig').splitlines(),1)]
        return ('csv' if suffix=='.csv' else 'text'),rows,'按原文件行号定位；不执行代码、命令或材料里的指令。'
    raise ValueError(f'暂不支持 {suffix or "无扩展名"}。请提供 PDF、PPTX、DOCX 或 UTF-8 文本。')

def main(run):
    state=read(run/'status.json')
    stage=state['currentStageId']
    if stage not in ('extract', 'report-data') or state['status']!='running':
        raise ValueError('当前不是读取阶段。请先登记，或根据缺项恢复任务。')
    request=read(run/'work'/'request.json')
    roots=[Path(x).resolve(strict=True) for x in request.get('readRoots',[])]
    inventory_path=run/'work'/'inventory.json'
    prior={}
    if stage=='report-data' and inventory_path.is_file():
        prior={entry['id']:entry for entry in read(inventory_path)['entries']}
    results=[]
    for src in request['inputs']:
        p=Path(src['path']).resolve(strict=True)
        key=src['id']
        if not re.fullmatch(r'[a-z0-9][a-z0-9._-]{0,63}',key) or not p.is_file() or not any(p.is_relative_to(r) for r in roots):
            raise ValueError('材料清单含无效编号或越界路径，不读取。')
        previous=prior.get(key)
        extracted=run/'work'/'extracted'/f'{key}.json'
        if (previous and previous['title']==src['title'] and previous['status'] in ('read', 'partial')
                and extracted.is_file()):
            results.append(previous)
            continue
        entry={'id':key,'title':src['title'],'status':'unreadable','type':p.suffix[1:].lower(),'total':0,'locations':[],'empty':[]}
        try:
            kind,rows,note=extract(p,key,run/'work')
            entry.update(type=kind,total=len(rows),locations=[x['loc'] for x in rows if x['text'].strip()],empty=[x['loc'] for x in rows if not x['text'].strip()],note=note)
            entry['status']='partial' if entry['locations'] and entry['empty'] else 'read' if entry['locations'] else 'unreadable'
            if kind=='pdf':
                entry['pages']=[{k:v for k,v in row.items() if k!='text'} for row in rows]
                entry['status']='partial' if any(row['evidence']=='dual' for row in rows) else entry['status']
            store(extracted,rows)
        except (OSError,ValueError,RuntimeError) as error:
            entry['note']=str(error)
        results.append(entry)
    store(inventory_path,{'entries':results,'at':datetime.datetime.now(datetime.timezone.utc).isoformat()})
    print(f'{len(results)} 个登记文件；{sum(x["status"] != "unreadable" for x in results)} 个提取到文字。')

if __name__ == '__main__':
    try: main(Path(sys.argv[1]).resolve(strict=True))
    except (OSError,ValueError,IndexError) as error:
        print(error,file=sys.stderr);sys.exit(1)
