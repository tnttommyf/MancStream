from pathlib import Path
import zipfile,posixpath,re,base64
from urllib.parse import unquote
from defusedxml import ElementTree as ET
from flask import abort,jsonify
import mutagen
from pypdf import PdfReader

def supported(name):
    ext=Path(name).suffix.lower()[1:]
    if ext in 'mp3 m4a m4b aac flac wav ogg opus'.split():return 'audio'
    if ext in 'epub pdf txt fb2 cbz'.split():return 'books'

def member(z,name):
    if z.getinfo(name).file_size>8*1024**2:raise ValueError()
    return z.read(name)

def epub(z):
    if 'META-INF/encryption.xml' in z.namelist():raise ValueError()
    package=ET.fromstring(member(z,'META-INF/container.xml')).find('.//{*}rootfile').get('full-path')
    xml=ET.fromstring(member(z,package))
    entries={it.get('id'):posixpath.normpath(posixpath.join(posixpath.dirname(package),unquote(it.get('href','')))) for it in xml.findall('.//{*}item')}
    spine=[entries[it.get('idref')] for it in xml.findall('.//{*}itemref') if it.get('idref') in entries]
    if not spine:raise ValueError()
    return xml,entries,spine

def comic(z):
    return sorted([n for n in z.namelist() if n.lower().endswith(('.jpg','.jpeg','.png','.webp'))],key=lambda n:re.sub(r'\d+',lambda m:m[0].zfill(16),n))

def fb(path):
    if path.stat().st_size>16*1024**2:raise ValueError()
    return ET.parse(path).getroot()

def describe(path,name,folder):
    ext=Path(name).suffix.lower();cover=None;duration=0
    meta={'title':Path(name).stem,'author':''}
    if supported(name)=='audio':
        file=mutagen.File(path)
        if file:
            tags=file.tags or {}
            def tag(*keys):
                for k in keys:
                    if k in tags:
                        val=tags[k]
                        return str(val[0] if isinstance(val,list) else val)[:4000]
                return ''
            album=tag('album','TALB','©alb')
            meta.update(album=album,title=album or Path(folder).name or tag('title','TIT2','©nam') or meta['title'],
                author=tag('albumartist','artist','TPE1','©ART','aART'),narrator=tag('narrator','TPE3','©wrt'),
                description=tag('description','desc','©cmt'),genre=tag('genre','TCON','©gen'),series=tag('series','grouping','©grp'))
            duration=float(file.info.length)
            if getattr(file,'pictures',[]):cover=file.pictures[0].data
            elif 'covr' in tags:cover=bytes(tags['covr'][0])
            elif hasattr(tags,'getall') and tags.getall('APIC'):cover=tags.getall('APIC')[0].data
        elif folder:meta['title']=Path(folder).name
        meta['groupKey']=str([folder,meta.get('album'),meta['author']])
    if ext=='.pdf':
        pdf=PdfReader(str(path))
        if pdf.is_encrypted:raise ValueError()
        info=pdf.metadata
        if info:meta.update(title=info.title or meta['title'],author=info.author or '')
    if ext=='.epub':
        with zipfile.ZipFile(path) as z:
            xml,entries,spine=epub(z)
            for k,field in [('title','title'),('author','creator'),('description','description'),('language','language')]:
                meta[k]=xml.findtext('.//{*}'+field) or meta.get(k,'')
            for el in xml.findall('.//{*}meta'):
                if el.get('name')=='calibre:series':meta['series']=el.get('content')
                if el.get('name')=='cover' and el.get('content') in entries:cover=member(z,entries[el.get('content')])
            for el in xml.findall('.//{*}item'):
                if 'cover-image' in el.get('properties',''):cover=member(z,entries[el.get('id')])
    if ext=='.cbz':
        with zipfile.ZipFile(path) as z:cover=member(z,comic(z)[0])
    if ext=='.fb2':
        x=fb(path);meta['title']=x.findtext('.//{*}book-title') or meta['title']
        meta['author']=' '.join(x.findtext('.//{*}author/{*}'+k) or '' for k in ['first-name','last-name'])
    if cover and (len(cover)>5*1024**2 or not cover.startswith((b'\xff\xd8\xff',b'\x89PNG'))):cover=None
    meta['cover']=bool(cover)
    return meta,cover,duration

def read_page(path,ext,n):
    if n<0:abort(404)
    if ext=='.txt':
        size=path.stat().st_size
        if n*8192>=size:abort(404)
        with path.open('rb') as f:
            f.seek(n*8192);raw=f.read(8196)
        end=8192
        while end<len(raw) and 128<=raw[end]<192:end+=1
        return jsonify(text=raw[:end].decode('utf8','ignore'),count=(size+8191)//8192)
    if ext=='.fb2':
        chapters=fb(path).findall('.//{*}body/{*}section')
        if n>=len(chapters):abort(404)
        return jsonify(text='\n'.join(chapters[n].itertext()),count=len(chapters))
    if ext=='.pdf':
        pdf=PdfReader(str(path))
        if n>=len(pdf.pages):abort(404)
        return jsonify(text=pdf.pages[n].extract_text() or '',count=len(pdf.pages))
    with zipfile.ZipFile(path) as z:
        if ext=='.cbz':
            names=comic(z)
            if n>=len(names):abort(404)
            return jsonify(image=base64.b64encode(member(z,names[n])).decode(),count=len(names))
        xml,entries,names=epub(z)
        if n>=len(names):abort(404)
        doc=ET.fromstring(member(z,names[n]))
        body=doc.find('.//{*}body')
        if body is None:abort(422)
        return jsonify(text='\n'.join(''.join(i.itertext()) for i in body.iter() if i.tag.split('}')[-1] in ('p','h1','h2','h3','li','blockquote')) or ''.join(body.itertext()),count=len(names))
