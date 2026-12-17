"""Prepare matching visual/OCR artifacts from authorized PDF pages for the agent to review."""
import os
from pathlib import Path
import subprocess
import tempfile


def prepare_pdf(src, key, work, store, read):
    import pymupdf
    from PIL import Image, ImageDraw

    directory = work / 'page-evidence' / key
    directory.mkdir(parents=True, exist_ok=True)
    script = Path(__file__).with_name('windows-ocr.ps1')
    windows = os.name == 'nt'
    ps = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
    args = [str(ps), '-NoProfile', '-NonInteractive', '-File', str(script)]
    if windows:
        try:
            probe = subprocess.run([*args, '-Probe'], capture_output=True, timeout=25, check=True)
            import json
            engine = json.loads(probe.stdout)
            unavailable = '' if engine['selected'] else '本机未提供简体中文 OCR 识别语言。'
        except (OSError, ValueError, subprocess.SubprocessError):
            engine, unavailable = None, '无法调用本机 Windows OCR 接口。'
    else:
        engine, unavailable = None, '此环境不是 Windows，不能调用 Windows 内置 OCR。'
    with pymupdf.open(src) as doc, tempfile.TemporaryDirectory(prefix='page-ocr-', dir=directory) as tmp:
        if doc.needs_pass:
            raise ValueError('PDF 有密码，请提供可读版本。')
        rows, visual = [], []
        for i, page in enumerate(doc, 1):
            text = page.get_text(sort=True).strip()
            # Treat image, vector and suspect text layers as mixed media. Text extraction alone does not cover a diagram.
            mixed = not text or '\ufffd' in text or bool(page.get_image_info()) or bool(page.get_drawings()) or bool(page.get_fonts() and '(cid:' in text)
            rows.append({'loc': str(i), 'text': text, 'evidence': 'dual' if mixed else 'text'})
            if mixed:
                visual.append(i)
        groups, all_inputs = [], []
        for offset in range(0, len(visual), 2):
            pages = visual[offset:offset+2]
            tag = f'p{pages[0]:04d}-{pages[-1]:04d}'
            pieces, ocr_manifest = [], []
            for i in pages:
                page = doc[i-1]
                limit = min(2000, engine['maxDimension']) if engine else 2000
                scale = min(limit/max(page.rect.width,page.rect.height), 3.5)
                pix = page.get_pixmap(matrix=pymupdf.Matrix(scale,scale), colorspace=pymupdf.csRGB, alpha=False)
                single = directory / f'page-{i:04d}.png'
                pix.save(str(single))
                tile = Image.open(single).convert('RGB')
                tile.thumbnail((1180, 1340), Image.Resampling.LANCZOS)
                pieces.append((i, tile))
                ocr_manifest.append({'id': key, 'page': i, 'path': str(single)})
            width = sum(im.width for _,im in pieces) + 20*(len(pieces)+1)
            image = Image.new('RGB',(width,max(im.height for _,im in pieces)+66),'#e8edf6')
            draw = ImageDraw.Draw(image)
            font_path = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'Fonts/msyh.ttc'
            try:
                from PIL import ImageFont
                font = ImageFont.truetype(str(font_path),22)
            except OSError:
                font = None
            x=20
            for i, tile in pieces:
                label = f'{src.name[:62]}  |  p. {i}' if font else f'{key}  |  p. {i}'
                draw.text((x,12),label,fill='#172347',font=font)
                image.paste(tile,(x,46))
                x+=tile.width+20
            collage = directory / f'{tag}.png'
            image.save(collage)
            all_inputs.extend(ocr_manifest)
            groups.append((pages,tag,collage))
        recognized={}
        # Reuse the recognizer within a document; bounded batches let failures stay local.
        for offset in range(0,len(all_inputs),32):
            batch=all_inputs[offset:offset+32]
            manifest=Path(tmp)/f'{offset}-in.json'
            raw=Path(tmp)/f'{offset}-out.json'
            store(manifest,batch)
            try:
                if unavailable: raise ValueError(unavailable)
                subprocess.run([*args,'-Manifest',str(manifest),'-Output',str(raw)],capture_output=True,timeout=180,check=True)
                payload=read(raw)
                if [r['page'] for r in payload['pages']] != [r['page'] for r in batch]: raise ValueError('OCR 返回的页码不匹配。')
                recognized.update({r['page']:r for r in payload['pages']})
            except (OSError, ValueError, subprocess.SubprocessError):
                recognized.update({r['page']:{'id':key,'page':r['page'],'status':'failed','text':'','reason':unavailable or '本批 OCR 调用失败。'} for r in batch})
        for pages,tag,collage in groups:
            result=directory/f'{tag}-ocr.json'
            items=[recognized[i] for i in pages]
            store(result,{'sourceId':key,'fileName':src.name,'collage':collage.name,'engine':engine,'pages':items})
            for item in items:
                i=item['page']
                rows[i-1].update(collage=collage.relative_to(work).as_posix(),ocr=result.relative_to(work).as_posix(),ocrStatus=item['status'],original=(directory/f'page-{i:04d}.png').relative_to(work).as_posix())
    return rows
