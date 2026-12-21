const html="<!doctype html><html lang=\"en-GB\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<title>MancStream</title><link rel=\"stylesheet\" href=\"/static/portal.css\"></head>\n<body><header><strong>MancStream</strong><span id=\"account\"></span></header>\n<h1></h1><p role=\"status\" id=\"status\"></p><main></main><script src=\"/static/portal.js\"></script></body></html>\n"
const css="*{box-sizing:border-box}\nbody{max-width:970px;margin:auto;padding:20px 14px 90px;background:radial-gradient(ellipse at top,var(--base),var(--surface) 85%) fixed;color:var(--ink);font:16px system-ui}\nheader,article,.line{display:flex;align-items:center;gap:12px;flex-wrap:wrap}\nheader{justify-content:space-between}\nheader strong{letter-spacing:.04em;color:var(--accent)}\nbutton,input,textarea,select,.button{font:inherit;border:1px solid var(--accent);border-radius:15px;min-height:44px;background:var(--surface);padding:10px;color:inherit;max-width:100%;margin:4px 2px}\nbutton,.button{background:linear-gradient(var(--base),var(--surface) 80%,var(--base));box-shadow:inset 0 2px 3px #ffffff42,inset 0 -3px 4px #0005,0 1px 5px #0003;font-weight:600;cursor:pointer;text-decoration:none}\nbutton:active{transform:translateY(1px)}\na{color:inherit}\narticle{margin:18px 0;border-bottom:1px solid var(--accent);padding-bottom:16px}\narticle>div{flex:1;min-width:50%;overflow-wrap:anywhere}\nimg{width:112px;object-fit:contain;max-height:168px;border-radius:12px}\nh1,h2{font-size:1.35rem}\np{white-space:pre-line}\n#status{color:var(--ink);position:sticky;top:0;background:var(--base);z-index:2}\naudio,progress,iframe,label>input:not([type=checkbox]),textarea{width:100%}\niframe{height:65vh;border:0}\niframe.yt{height:auto;aspect-ratio:16/9;min-height:200px}\nlabel{display:block}\n#reader{border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere;padding:16px;margin:12px 0;min-height:45vh}\n#reader img{width:100%;max-height:none}\ninput[type=range]{width:100%;accent-color:var(--accent)}\n"
const portal="(() => {\n  // node_modules/fflate/esm/browser.js\n  var u8 = Uint8Array;\n  var u16 = Uint16Array;\n  var i32 = Int32Array;\n  var fleb = new u8([\n    0,\n    0,\n    0,\n    0,\n    0,\n    0,\n    0,\n    0,\n    1,\n    1,\n    1,\n    1,\n    2,\n    2,\n    2,\n    2,\n    3,\n    3,\n    3,\n    3,\n    4,\n    4,\n    4,\n    4,\n    5,\n    5,\n    5,\n    5,\n    0,\n    /* unused */\n    0,\n    0,\n    /* impossible */\n    0\n  ]);\n  var fdeb = new u8([\n    0,\n    0,\n    0,\n    0,\n    1,\n    1,\n    2,\n    2,\n    3,\n    3,\n    4,\n    4,\n    5,\n    5,\n    6,\n    6,\n    7,\n    7,\n    8,\n    8,\n    9,\n    9,\n    10,\n    10,\n    11,\n    11,\n    12,\n    12,\n    13,\n    13,\n    /* unused */\n    0,\n    0\n  ]);\n  var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);\n  var freb = function(eb, start) {\n    var b = new u16(31);\n    for (var i2 = 0; i2 < 31; ++i2) {\n      b[i2] = start += 1 << eb[i2 - 1];\n    }\n    var r = new i32(b[30]);\n    for (var i2 = 1; i2 < 30; ++i2) {\n      for (var j = b[i2]; j < b[i2 + 1]; ++j) {\n        r[j] = j - b[i2] << 5 | i2;\n      }\n    }\n    return { b, r };\n  };\n  var _a = freb(fleb, 2);\n  var fl = _a.b;\n  var revfl = _a.r;\n  fl[28] = 258, revfl[258] = 28;\n  var _b = freb(fdeb, 0);\n  var fd = _b.b;\n  var revfd = _b.r;\n  var rev = new u16(32768);\n  for (i = 0; i < 32768; ++i) {\n    x = (i & 43690) >> 1 | (i & 21845) << 1;\n    x = (x & 52428) >> 2 | (x & 13107) << 2;\n    x = (x & 61680) >> 4 | (x & 3855) << 4;\n    rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;\n  }\n  var x;\n  var i;\n  var hMap = (function(cd, mb, r) {\n    var s = cd.length;\n    var i2 = 0;\n    var l = new u16(mb);\n    for (; i2 < s; ++i2) {\n      if (cd[i2])\n        ++l[cd[i2] - 1];\n    }\n    var le = new u16(mb);\n    for (i2 = 1; i2 < mb; ++i2) {\n      le[i2] = le[i2 - 1] + l[i2 - 1] << 1;\n    }\n    var co;\n    if (r) {\n      co = new u16(1 << mb);\n      var rvb = 15 - mb;\n      for (i2 = 0; i2 < s; ++i2) {\n        if (cd[i2]) {\n          var sv = i2 << 4 | cd[i2];\n          var r_1 = mb - cd[i2];\n          var v = le[cd[i2] - 1]++ << r_1;\n          for (var m = v | (1 << r_1) - 1; v <= m; ++v) {\n            co[rev[v] >> rvb] = sv;\n          }\n        }\n      }\n    } else {\n      co = new u16(s);\n      for (i2 = 0; i2 < s; ++i2) {\n        if (cd[i2]) {\n          co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];\n        }\n      }\n    }\n    return co;\n  });\n  var flt = new u8(288);\n  for (i = 0; i < 144; ++i)\n    flt[i] = 8;\n  var i;\n  for (i = 144; i < 256; ++i)\n    flt[i] = 9;\n  var i;\n  for (i = 256; i < 280; ++i)\n    flt[i] = 7;\n  var i;\n  for (i = 280; i < 288; ++i)\n    flt[i] = 8;\n  var i;\n  var fdt = new u8(32);\n  for (i = 0; i < 32; ++i)\n    fdt[i] = 5;\n  var i;\n  var flrm = /* @__PURE__ */ hMap(flt, 9, 1);\n  var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);\n  var max = function(a) {\n    var m = a[0];\n    for (var i2 = 1; i2 < a.length; ++i2) {\n      if (a[i2] > m)\n        m = a[i2];\n    }\n    return m;\n  };\n  var bits = function(d, p, m) {\n    var o = p / 8 | 0;\n    return (d[o] | d[o + 1] << 8) >> (p & 7) & m;\n  };\n  var bits16 = function(d, p) {\n    var o = p / 8 | 0;\n    return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);\n  };\n  var shft = function(p) {\n    return (p + 7) / 8 | 0;\n  };\n  var slc = function(v, s, e) {\n    if (s == null || s < 0)\n      s = 0;\n    if (e == null || e > v.length)\n      e = v.length;\n    return new u8(v.subarray(s, e));\n  };\n  var ec = [\n    \"unexpected EOF\",\n    \"invalid block type\",\n    \"invalid length/literal\",\n    \"invalid distance\",\n    \"stream finished\",\n    \"no stream handler\",\n    ,\n    // determined by compression function\n    \"no callback\",\n    \"invalid UTF-8 data\",\n    \"invalid extra field\",\n    \"date not in range 1980-2099\",\n    \"filename too long\",\n    \"stream finishing\",\n    \"invalid zip data\",\n    // determined by unknown compression method\n    \"comment too long\"\n  ];\n  var err = function(ind, msg, nt) {\n    var e = new Error(msg || ec[ind]);\n    e.code = ind;\n    if (Error.captureStackTrace)\n      Error.captureStackTrace(e, err);\n    if (!nt)\n      throw e;\n    return e;\n  };\n  var inflt = function(dat, st, buf, dict) {\n    var sl = dat.length, dl = dict ? dict.length : 0, tbts = sl * 8;\n    var noBuf = !buf, fst = st.i;\n    var resize = noBuf || fst != 2;\n    var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;\n    if (!sl || final && !lm)\n      return noBuf ? new u8(0) : buf.subarray(0, st.b || 0);\n    if (noBuf)\n      buf = new u8(sl * 3);\n    var cbuf = function(l2) {\n      var bl = buf.length;\n      if (l2 > bl) {\n        var nbuf = new u8(Math.max(bl * 2, l2));\n        nbuf.set(buf);\n        buf = nbuf;\n      }\n    };\n    do {\n      if (!lm) {\n        final = bits(dat, pos, 1);\n        var type = bits(dat, pos + 1, 3);\n        pos += 3;\n        if (!type) {\n          var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t2 = s + l;\n          if (t2 > sl) {\n            if (fst)\n              err(0);\n            break;\n          }\n          if (resize)\n            cbuf(bt + l);\n          buf.set(dat.subarray(s, Math.min(t2, s + buf.length - bt)), bt);\n          st.b = bt += l, st.p = pos = t2 * 8, st.f = final;\n          continue;\n        } else if (type == 1)\n          lm = flrm, dm = fdrm, lbt = 9, dbt = 5;\n        else if (type == 2) {\n          var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;\n          var tl = hLit + bits(dat, pos + 5, 31) + 1;\n          pos += 14;\n          var ldt = new u8(tl);\n          var clt = new u8(19);\n          for (var i2 = 0; i2 < hcLen; ++i2) {\n            clt[clim[i2]] = bits(dat, pos + i2 * 3, 7);\n          }\n          pos += hcLen * 3;\n          var clb = max(clt), clbmsk = (1 << clb) - 1;\n          var clm = hMap(clt, clb, 1);\n          for (var i2 = 0; i2 < tl; ) {\n            var r = clm[bits(dat, pos, clbmsk)];\n            pos += r & 15;\n            var s = r >> 4;\n            if (s < 16) {\n              ldt[i2++] = s;\n            } else {\n              var c = 0, n = 0;\n              if (s == 16)\n                n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i2 - 1];\n              else if (s == 17)\n                n = 3 + bits(dat, pos, 7), pos += 3;\n              else if (s == 18)\n                n = 11 + bits(dat, pos, 127), pos += 7;\n              while (n--)\n                ldt[i2++] = c;\n            }\n          }\n          var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);\n          lbt = max(lt);\n          dbt = max(dt);\n          lm = hMap(lt, lbt, 1);\n          dm = hMap(dt, dbt, 1);\n        } else\n          err(1);\n        if (pos > tbts) {\n          if (fst)\n            err(0);\n          break;\n        }\n      }\n      if (resize)\n        cbuf(bt + 131072);\n      var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;\n      var lpos = pos;\n      for (; ; lpos = pos) {\n        var c = lm[bits16(dat, pos) & lms], sym = c >> 4;\n        pos += c & 15;\n        if (pos > tbts) {\n          if (fst)\n            err(0);\n          break;\n        }\n        if (!c)\n          err(2);\n        if (sym < 256)\n          buf[bt++] = sym;\n        else if (sym == 256) {\n          lpos = pos, lm = null;\n          break;\n        } else {\n          var add = sym - 254;\n          if (sym > 264) {\n            var i2 = sym - 257, b = fleb[i2];\n            add = bits(dat, pos, (1 << b) - 1) + fl[i2];\n            pos += b;\n          }\n          var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;\n          if (!d)\n            err(3);\n          pos += d & 15;\n          var dt = fd[dsym];\n          if (dsym > 3) {\n            var b = fdeb[dsym];\n            dt += bits16(dat, pos) & (1 << b) - 1, pos += b;\n          }\n          if (pos > tbts) {\n            if (fst)\n              err(0);\n            break;\n          }\n          if (resize)\n            cbuf(bt + 131072);\n          var end = bt + add;\n          if (bt < dt) {\n            var shift = dl - dt, dend = Math.min(dt, end);\n            if (shift + bt < 0)\n              err(3);\n            for (; bt < dend; ++bt)\n              buf[bt] = dict[shift + bt];\n          }\n          for (; bt < end; ++bt)\n            buf[bt] = buf[bt - dt];\n        }\n      }\n      st.l = lm, st.p = lpos, st.b = bt, st.f = final;\n      if (lm)\n        final = 1, st.m = lbt, st.d = dm, st.n = dbt;\n    } while (!final && (resize || bt < buf.length));\n    return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);\n  };\n  var et = /* @__PURE__ */ new u8(0);\n  var b2 = function(d, b) {\n    return d[b] | d[b + 1] << 8;\n  };\n  var b4 = function(d, b) {\n    return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;\n  };\n  var b8 = function(d, b) {\n    return b4(d, b) + b4(d, b + 4) * 4294967296;\n  };\n  function inflateSync(data, opts) {\n    return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);\n  }\n  var td = typeof TextDecoder != \"undefined\" && /* @__PURE__ */ new TextDecoder();\n  var tds = 0;\n  try {\n    td.decode(et, { stream: true });\n    tds = 1;\n  } catch (e) {\n  }\n  var dutf8 = function(d) {\n    for (var r = \"\", i2 = 0; ; ) {\n      var c = d[i2++];\n      var eb = (c > 127) + (c > 223) + (c > 239);\n      if (i2 + eb > d.length)\n        return { s: r, r: slc(d, i2 - 1) };\n      if (!eb)\n        r += String.fromCharCode(c);\n      else if (eb == 3) {\n        c = ((c & 15) << 18 | (d[i2++] & 63) << 12 | (d[i2++] & 63) << 6 | d[i2++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);\n      } else if (eb & 1)\n        r += String.fromCharCode((c & 31) << 6 | d[i2++] & 63);\n      else\n        r += String.fromCharCode((c & 15) << 12 | (d[i2++] & 63) << 6 | d[i2++] & 63);\n    }\n  };\n  function strFromU8(dat, latin1) {\n    if (latin1) {\n      var r = \"\";\n      for (var i2 = 0; i2 < dat.length; i2 += 16384)\n        r += String.fromCharCode.apply(null, dat.subarray(i2, i2 + 16384));\n      return r;\n    } else if (td) {\n      return td.decode(dat);\n    } else {\n      var _a2 = dutf8(dat), s = _a2.s, r = _a2.r;\n      if (r.length)\n        err(8);\n      return s;\n    }\n  }\n  var slzh = function(d, b) {\n    return b + 30 + b2(d, b + 26) + b2(d, b + 28);\n  };\n  var dzs = function(d, u, c) {\n    return u ? strFromU8(d) : c ? c(d) : strFromU8(d, true);\n  };\n  var rzd = function(e) {\n    return new Date((e >> 25) + 1980, (e >> 21 & 15) - 1, e >> 16 & 31, e >> 11 & 31, e >> 5 & 63, (e & 31) << 1);\n  };\n  var zh = function(d, b, c) {\n    var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = dzs(d.subarray(b + 46, b + 46 + fnl), b2(d, b + 8) & 2048, c), es = b + 46 + fnl;\n    var _a2 = z64hs(d, es, efl, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a2[0], su = _a2[1], off = _a2[2];\n    return [b2(d, b + 10), rzd(b4(d, b + 12)), sc, su, fn, es + efl + b2(d, b + 32), b4(d, b + 38), off];\n  };\n  var z64hs = function(d, b, l, sc, su, off) {\n    var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;\n    var nf = nsc + nsu + noff;\n    if (nf) {\n      for (; b + 4 < e; b += 4 + b2(d, b + 2)) {\n        if (b2(d, b) == 1) {\n          return [\n            nsc ? b8(d, b + 4 + 8 * nsu) : sc,\n            nsu ? b8(d, b + 4) : su,\n            noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,\n            1\n          ];\n        }\n      }\n    }\n    return [sc, su, off, 0];\n  };\n  function unzipSync(data, opts) {\n    var files = /* @__PURE__ */ Object.create(null);\n    var l = data.length;\n    var e = l - 22;\n    for (; b4(data, e) != 101010256; --e) {\n      if (e < 0 || l - e > 65558)\n        err(13);\n    }\n    ;\n    var c = b2(data, e + 8);\n    var o = b4(data, e + 16);\n    if (b4(data, e - 20) == 117853008) {\n      var ze = b8(data, e - 12);\n      if (b4(data, ze) == 101075792) {\n        c = b4(data, ze + 32);\n        o = b8(data, ze + 48);\n      }\n    }\n    if (!c)\n      return files;\n    var fltr = opts && opts.filter;\n    var fnd = opts && opts.filenameDecoder;\n    for (var i2 = 0; i2 < c; ++i2) {\n      var _a2 = zh(data, o, fnd), c_1 = _a2[0], mtm = _a2[1], sc = _a2[2], su = _a2[3], fn = _a2[4], no = _a2[5], ea = _a2[6], off = _a2[7], b = slzh(data, off);\n      o = no;\n      if (o > l || b + sc > l || c_1 == 8 && su > sc * 1032)\n        err(13);\n      if (!fltr || fltr({\n        name: fn,\n        compression: c_1,\n        mtime: mtm,\n        attrs: ea,\n        size: sc,\n        originalSize: su\n      })) {\n        if (!c_1)\n          files[fn] = slc(data, b, b + sc);\n        else if (c_1 == 8)\n          files[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });\n        else\n          err(14, \"unknown compression type \" + c_1);\n      }\n    }\n    return files;\n  }\n\n  // <stdin>\n  async function bookPages(file) {\n    const url = \"/api/file/\" + file.id;\n    const suffix = file.name.split(\".\").pop().toLowerCase();\n    if (suffix === \"pdf\") return null;\n    if (file.size > 32 * 1024 * 1024) throw Error(t(\"Please download this large book\", \"Bitte dieses gro\\xDFe Buch herunterladen\"));\n    const r = await fetch(url);\n    if (!r.ok) throw Error(\"HTTP \" + r.status);\n    const data = new Uint8Array(await r.arrayBuffer());\n    const decode = (b) => new TextDecoder().decode(b);\n    const xml = (b) => {\n      const doc = new DOMParser().parseFromString(decode(b), \"application/xml\");\n      if (doc.querySelector(\"parsererror\")) throw Error(t(\"Invalid book\", \"Buch nicht lesbar\"));\n      return doc;\n    };\n    const pages = [];\n    function add(text) {\n      text = text.trim();\n      for (let i2 = 0; i2 < text.length; i2 += 5e3) pages.push({ text: text.slice(i2, i2 + 5e3) });\n    }\n    function content(doc) {\n      for (const node of doc.querySelectorAll(\"script,style,head\")) node.remove();\n      const blocks = doc.querySelectorAll(\"p,h1,h2,h3,h4,li\");\n      add(blocks.length ? Array.from(blocks, (x2) => x2.textContent).join(\"\\n\\n\") : doc.documentElement.textContent);\n    }\n    if (suffix === \"txt\") add(decode(data));\n    else if (suffix === \"fb2\") content(xml(data));\n    else {\n      let budget = 48 * 1024 * 1024;\n      const files = unzipSync(data, { filter: (f) => {\n        if (!(suffix === \"cbz\" ? /\\.(jpe?g|png|webp)$/i : /\\.(xml|opf|x?html?)$/i).test(f.name)) return false;\n        budget -= f.originalSize;\n        if (budget < 0) throw Error(t(\"Book too large\", \"Buch zu gro\\xDF\"));\n        return true;\n      } });\n      if (suffix === \"cbz\") {\n        for (const name of Object.keys(files).sort((a, b) => a.localeCompare(b, \"en\", { numeric: true }))) pages.push({ bytes: files[name] });\n      } else {\n        if (files[\"META-INF/encryption.xml\"]) throw Error(t(\"Protected EPUB\", \"Gesch\\xFCtztes EPUB\"));\n        const opf = xml(files[\"META-INF/container.xml\"]).querySelector(\"rootfile\").getAttribute(\"full-path\");\n        const doc = xml(files[opf]);\n        const names = new Map(Array.from(doc.querySelectorAll(\"item\"), (n) => [n.id, n.getAttribute(\"href\")]));\n        for (const part of doc.querySelectorAll(\"itemref\")) {\n          const name = decodeURIComponent(new URL(names.get(part.getAttribute(\"idref\")), \"https://book.invalid/\" + opf).pathname.slice(1));\n          if (files[name]) content(xml(files[name]));\n        }\n      }\n    }\n    if (!pages.length) throw Error(t(\"No readable pages\", \"Keine lesbaren Seiten\"));\n    return (i2) => {\n      const p = pages[i2];\n      if (!p) throw Error(t(\"Page unavailable\", \"Seite nicht verf\\xFCgbar\"));\n      let image;\n      if (p.bytes) {\n        let raw = \"\";\n        for (let j = 0; j < p.bytes.length; j += 8192) raw += String.fromCharCode(...p.bytes.subarray(j, j + 8192));\n        image = btoa(raw);\n      }\n      return { count: pages.length, text: p.text, image };\n    };\n  }\n  async function duration(file) {\n    if (!/\\.(mp3|m4[ab]|aac|flac|wav|ogg|opus)$/i.test(file.name)) return 0;\n    const audio = new Audio(), url = URL.createObjectURL(file);\n    try {\n      return await new Promise((resolve) => {\n        const timeout = setTimeout(() => resolve(0), 4500);\n        audio.onloadedmetadata = audio.onerror = () => {\n          clearTimeout(timeout);\n          resolve(Number.isFinite(audio.duration) ? audio.duration : 0);\n        };\n        audio.preload = \"metadata\";\n        audio.src = url;\n      });\n    } finally {\n      URL.revokeObjectURL(url);\n    }\n  }\n  window.r2Portal = { duration, bookPages };\n  var $ = (q) => document.querySelector(q);\n  var area = location.pathname.slice(1);\n  var query = new URLSearchParams(location.search);\n  if (query.has(\"lang\")) localStorage.setItem(\"look\", query.toString());\n  var look = new URLSearchParams(localStorage.getItem(\"look\") || \"\");\n  var de = look.get(\"lang\") === \"de\";\n  var t = (en, d) => de ? d : en;\n  var headings = { audio: t(\"Audiobooks\", \"H\\xF6rb\\xFCcher\"), books: \"E-Books\", youtube: \"YouTube\" };\n  document.documentElement.lang = de ? \"de\" : \"en-GB\";\n  $(\"h1\").textContent = headings[area];\n  var base = look.get(\"base\") || \"#0a1a31\";\n  var light = parseInt(base.slice(1, 3), 16) > 210;\n  for (const [k, v] of Object.entries({ base, accent: look.get(\"accent\") || \"#ffbb99\", ink: light ? \"#101722\" : \"#f4f6fd\", surface: light ? \"#ffffff\" : \"#040912\" }))\n    if (/^#[a-f0-9]{6}$/i.test(v)) document.body.style.setProperty(\"--\" + k, v);\n  var main = $(\"main\");\n  var say = (msg) => $(\"#status\").textContent = msg;\n  function el(tag, txt = \"\", parent = main) {\n    const e = document.createElement(tag);\n    e.textContent = txt;\n    parent.append(e);\n    return e;\n  }\n  function run(fn) {\n    return async () => {\n      try {\n        say(\"\");\n        await fn();\n      } catch (e) {\n        say(e.message || t(\"Operation failed\", \"Vorgang fehlgeschlagen\"));\n      }\n    };\n  }\n  function btn(label, fn, parent = main) {\n    let b = el(\"button\", label, parent);\n    b.onclick = run(fn);\n    return b;\n  }\n  function field(name, type = \"text\", parent = main) {\n    let l = el(\"label\", name, parent), e = el(type === \"textarea\" ? \"textarea\" : \"input\", \"\", l);\n    if (type !== \"textarea\") e.type = type;\n    return e;\n  }\n  function select(options, fn, parent = main) {\n    const e = el(\"select\", \"\", parent);\n    for (const [k, v] of options) e.add(new Option(v, k));\n    e.onchange = run(() => fn(e.value));\n    return e;\n  }\n  function link(title, url, parent = main) {\n    const u = new URL(url, location.href);\n    if (u.origin !== location.origin && u.protocol !== \"https:\") return;\n    const a = el(\"a\", title, parent);\n    a.href = u.href;\n    a.className = \"button\";\n    return a;\n  }\n  async function api(path, body) {\n    const r = await fetch(\"/api/\" + path, body === void 0 ? {} : { method: \"POST\", headers: { \"X-MancStream\": \"1\", \"Content-Type\": body instanceof Blob ? \"application/octet-stream\" : \"application/json\" }, body: body instanceof Blob ? body : JSON.stringify(body), keepalive: !!path.startsWith(\"progress/\") });\n    if (!r.ok) {\n      const msg = { 401: t(\"Please sign in\", \"Bitte anmelden\"), 403: t(\"Access denied. Check permissions or Premium.\", \"Zugriff verweigert. Rechte oder Premium pr\\xFCfen.\"), 404: t(\"Not available.\", \"Nicht verf\\xFCgbar.\"), 409: t(\"Select the same files again to resume.\", \"Zum Fortsetzen dieselben Dateien erneut ausw\\xE4hlen.\"), 415: t(\"Unsupported format or size\", \"Format oder Gr\\xF6\\xDFe nicht unterst\\xFCtzt\"), 422: t(\"Cannot read this file\", \"Datei nicht lesbar\"), 429: t(\"Too many requests\", \"Zu viele Anfragen\"), 503: t(\"Developer configuration missing\", \"Entwicklerkonfiguration fehlt\") };\n      throw Object.assign(new Error(msg[r.status] || \"HTTP \" + r.status), { code: r.status });\n    }\n    return r.json();\n  }\n  var lib;\n  var active;\n  var stop = () => {\n  };\n  var sort = \"added\";\n  var term = \"\";\n  var inAudioApp = area === \"audio\" && query.get(\"app\") === \"1\";\n  var inBookApp = area === \"books\" && query.get(\"app\") === \"1\";\n  function bookImport() {\n    const picker = el(\"input\");\n    picker.type = \"file\";\n    picker.multiple = true;\n    picker.hidden = true;\n    picker.accept = \".epub,.pdf,.txt,.fb2,.cbz,application/pdf,application/epub+zip,text/plain\";\n    const open = btn(t(\"Import\", \"Importieren\"), () => {\n      picker.value = \"\";\n      picker.click();\n    });\n    open.style.cssText = \"width:100%;margin:12px 0;font-weight:700;color:var(--accent);min-height:50px\";\n    const progress = el(\"div\");\n    picker.onchange = run(async () => {\n      const files = Array.from(picker.files);\n      if (!files.length) return;\n      if (files.some((f) => !/[.](epub|pdf|txt|fb2|cbz)$/i.test(f.name))) throw Error(t(\"Choose EPUB, PDF, TXT, FB2 or CBZ\", \"Bitte EPUB, PDF, TXT, FB2 oder CBZ w\\xE4hlen\"));\n      progress.replaceChildren();\n      open.disabled = true;\n      try {\n        await upload(files, \"\", \"\", progress);\n      } finally {\n        open.disabled = false;\n      }\n    });\n  }\n  function readerLogin() {\n    const panel = el(\"details\");\n    el(\"summary\", t(\"Open with private address\", \"Mit privater Adresse \\xF6ffnen\"), panel);\n    const address = field(t(\"Private app address\", \"Private App-Adresse\"), \"password\", panel);\n    address.autocomplete = \"off\";\n    btn(t(\"Open library\", \"Bibliothek \\xF6ffnen\"), async () => {\n      const u = new URL(address.value.trim());\n      if (u.origin !== location.origin || !/^#[a-f0-9]{64}$/.test(u.hash)) throw Error(t(\"Check address\", \"Adresse pr\\xFCfen\"));\n      await api(\"device\", { address: u.hash.slice(1) });\n      await load();\n    }, panel);\n  }\n  function audioImport(parent) {\n    const picker = el(\"input\", \"\", parent);\n    picker.type = \"file\";\n    picker.multiple = true;\n    picker.hidden = true;\n    picker.accept = \"audio/*,.mp3,.m4a,.m4b,.aac,.flac,.wav,.ogg,.opus\";\n    const open = btn(t(\"Import\", \"Importieren\"), () => {\n      picker.value = \"\";\n      picker.click();\n    }, parent);\n    open.style.cssText = \"width:100%;margin:12px 0;font-weight:700;color:var(--accent);min-height:50px\";\n    const box = el(\"div\", \"\", parent);\n    picker.onchange = run(async () => {\n      box.replaceChildren();\n      const files = Array.from(picker.files).filter((f) => /\\.(mp3|m4[ab]|aac|flac|wav|ogg|opus)$/i.test(f.name));\n      if (!files.length || files.length !== picker.files.length) throw Error(t(\"Choose audio files only\", \"Bitte nur Audiodateien ausw\\xE4hlen\"));\n      const sendFiles = async (group) => {\n        const controls = Array.from(main.querySelectorAll(\"button,input,select\"));\n        controls.forEach((x2) => x2.disabled = true);\n        try {\n          await upload(files, \"\", group, box);\n        } finally {\n          controls.forEach((x2) => x2.disabled = false);\n        }\n      };\n      if (files.length === 1) return sendFiles(\"\");\n      el(\"p\", files.length + t(\" files selected\", \" Dateien ausgew\\xE4hlt\"), box);\n      const title = field(t(\"Audiobook title\", \"H\\xF6rbuchtitel\"), \"text\", box);\n      btn(t(\"Import as chapters\", \"Als Kapitel importieren\"), () => {\n        const value = title.value.trim();\n        if (!value || value.length > 240) throw Error(t(\"Enter a title\", \"Bitte einen Titel eingeben\"));\n        return sendFiles(\"app/\" + value.replaceAll(\"/\", \"\\u2215\"));\n      }, box);\n      btn(t(\"Import as separate books\", \"Als einzelne H\\xF6rb\\xFCcher importieren\"), () => sendFiles(\"\"), box);\n      btn(t(\"Cancel\", \"Abbrechen\"), () => box.replaceChildren(), box);\n    });\n  }\n  function login() {\n    main.replaceChildren();\n    if (inAudioApp || inBookApp) {\n      const access = el(\"details\");\n      const summary = el(\"summary\", t(\"Import\", \"Importieren\"), access);\n      summary.className = \"button\";\n      summary.style.cssText = \"display:block;text-align:center;margin:14px 0;color:var(--accent)\";\n      el(\"p\", inBookApp ? t(\"Sign in as the owner to import e-books.\", \"Zum Importieren von E-Books mit dem Inhaberpasswort anmelden.\") : t(\"Sign in as the owner to import audiobooks.\", \"Zum Importieren mit dem Inhaberpasswort anmelden.\"), access);\n      const pw2 = field(t(\"Password\", \"Passwort\"), \"password\", access);\n      pw2.autocomplete = \"current-password\";\n      btn(t(\"Sign in\", \"Anmelden\"), async () => {\n        await api(\"login\", { name: \"owner\", password: pw2.value });\n        await load();\n      }, access);\n      readerLogin();\n      return;\n    }\n    const name = field(t(\"Account\", \"Konto\")), pw = field(t(\"Password\", \"Passwort\"), \"password\");\n    if (window.r2Portal) {\n      name.value = \"owner\";\n      name.readOnly = true;\n    }\n    btn(t(\"Sign in\", \"Anmelden\"), async () => {\n      await api(\"login\", { name: name.value, password: pw.value });\n      await load();\n    });\n  }\n  async function load() {\n    stop();\n    stop = () => {\n    };\n    main.replaceChildren();\n    if (window.r2Portal && area === \"youtube\") {\n      const status = await api(\"account/\" + area);\n      if (!status.enabled) {\n        say(t(\"Provider credentials are missing\", \"Entwicklerzugang fehlt\"));\n        return;\n      }\n      if (!status.linked) {\n        btn(t(\"Connect\", \"Konto verbinden\"), async () => location.assign((await api(\"connect/\" + area, {})).url));\n        return;\n      }\n      return service();\n    }\n    try {\n      lib = await api(\"library\");\n    } catch (e) {\n      if (e.code === 401) return login();\n      throw e;\n    }\n    if (lib.guest && area === \"youtube\") return login();\n    $(\"#account\").textContent = lib.guest ? \"\" : lib.name + \" \";\n    if (lib.guest) btn(t(\"Owner sign-in\", \"Inhaber-Anmeldung\"), login, $(\"#account\"));\n    else\n      btn(t(\"Log out\", \"Abmelden\"), async () => {\n        stop();\n        await api(\"logout\", {});\n        location.reload();\n      }, $(\"#account\"));\n    if (area === \"youtube\") return service();\n    if (lib.owner) {\n      if (inAudioApp) audioImport(main);\n      if (inBookApp) bookImport();\n      if (area === \"books\" && window.r2Portal) discoverBooks(el(\"section\"));\n      const shared = el(\"details\");\n      el(\"summary\", t(\"Library access\", \"Bibliothekszugang\"), shared);\n      if (lib.address) {\n        const address = field(t(\"Private app address\", \"Private App-Adresse\"), \"password\", shared);\n        address.readOnly = true;\n        address.value = lib.address;\n        btn(t(\"Copy for MancStream\", \"F\\xFCr MancStream kopieren\"), async () => {\n          await navigator.clipboard.writeText(lib.address);\n          say(t(\"Copied\", \"Kopiert\"));\n        }, shared);\n        el(\"p\", t(\"Anyone with this address can read and download.\", \"Wer diese Adresse hat, kann lesen und herunterladen.\"), shared);\n      } else el(\"p\", t(\"All current and future books and audiobooks. Individual shares remain separate.\", \"Alle bisherigen und zuk\\xFCnftigen B\\xFCcher und H\\xF6rb\\xFCcher. Einzelfreigaben gelten unabh\\xE4ngig davon.\"), shared);\n      for (const name of lib.users) {\n        const box = field(name, \"checkbox\", shared);\n        box.checked = lib.readers.includes(name);\n        box.onchange = run(async () => {\n          box.disabled = true;\n          try {\n            await api(\"reader\", { name, enabled: box.checked });\n            await load();\n          } catch (e) {\n            box.checked = !box.checked;\n            box.disabled = false;\n            throw e;\n          }\n        });\n      }\n      if (!inAudioApp && !inBookApp) {\n        const panel = el(\"details\");\n        el(\"summary\", t(\"Import\", \"Importieren\"), panel);\n        for (const folder of [false, true]) {\n          const file = field(folder ? t(\"Folder\", \"Ordner\") : t(\"Files\", \"Dateien\"), \"file\", panel);\n          file.multiple = true;\n          if (folder) file.setAttribute(\"webkitdirectory\", \"\");\n          file.onchange = run(() => upload(file.files));\n        }\n      }\n    }\n    const search = field(t(\"Search\", \"Suche\"), \"search\");\n    search.value = term;\n    search.oninput = () => {\n      term = search.value;\n      render();\n    };\n    select([[\"added\", t(\"Latest added\", \"Zuletzt hinzugef\\xFCgt\")], [\"stamp\", t(\"Continue\", \"Fortsetzen\")], [\"title\", t(\"Title\", \"Titel\")], [\"author\", t(\"Author\", \"Autor\")], [\"series\", t(\"Series\", \"Reihe\")], [\"genre\", \"Genre\"], [\"language\", t(\"Language\", \"Sprache\")]], (k) => {\n      sort = k;\n      render();\n    }).value = sort;\n    const list = el(\"div\");\n    function render() {\n      list.replaceChildren();\n      const rows = lib.books.filter((b) => b.kind === area && Object.values(b.details).join(\" \").toLowerCase().includes(term.toLowerCase()) && (sort !== \"stamp\" || b.stamp));\n      rows.sort((a, b) => [\"added\", \"stamp\"].includes(sort) ? b[sort] - a[sort] : String(a.details[sort] || \"\").localeCompare(b.details[sort] || \"\", void 0, { numeric: true }));\n      if (!rows.length) el(\"p\", t(\"No matching shared books yet.\", \"Noch keine passenden freigegebenen B\\xFCcher.\"), list);\n      for (const b of rows) {\n        const a = el(\"article\", \"\", list);\n        if (b.details.cover) {\n          const img = el(\"img\", \"\", a);\n          img.loading = \"lazy\";\n          img.src = \"/api/cover/\" + b.id;\n        }\n        const d = el(\"div\", \"\", a);\n        btn(b.details.title, () => openBook(b), d);\n        el(\"p\", [b.details.author, b.details.series, b.details.narrator].filter(Boolean).join(\" \\xB7 \"), d);\n        if (lib.owner) btn(t(\"Edit & share\", \"Bearbeiten & freigeben\"), () => edit(b), d);\n      }\n    }\n    render();\n  }\n  async function upload(files, book = \"\", group = \"\", parent = main) {\n    const meter = el(\"progress\", \"\", parent);\n    meter.max = 1;\n    let duplicates = 0;\n    for (const file of files) {\n      if (!/\\.(mp3|m4[ab]|aac|flac|wav|ogg|opus|pdf|epub|txt|fb2|cbz)$/i.test(file.name)) {\n        if (files.length === 1) throw Error(t(\"Unsupported file\", \"Datei nicht unterst\\xFCtzt\"));\n        continue;\n      }\n      const folder = group || file.webkitRelativePath?.split(\"/\").slice(0, -1).join(\"/\") || \"\";\n      if (inAudioApp) say(file.name + \" \\u2026\");\n      const { id, offset, chunk } = await api(\"upload\", { seconds: await window.r2Portal?.duration(file), name: file.name, size: file.size, modified: file.lastModified, folder, book });\n      let pos = offset;\n      do {\n        const block = file.slice(pos, pos + (chunk || 4 * 1024 * 1024));\n        say(file.name + \" \\xB7 \" + Math.floor(pos / file.size * 100) + \"%\");\n        const res = await api(\"upload/\" + id + \"?offset=\" + pos, block);\n        if (res.duplicate) duplicates++;\n        pos += block.size;\n        meter.value = pos / file.size;\n      } while (pos < file.size);\n    }\n    say(t(\"Upload complete. Duplicates \", \"Upload abgeschlossen. Duplikate \") + duplicates);\n    await load();\n  }\n  function edit(b) {\n    main.replaceChildren();\n    const fields = {};\n    for (const [k, l] of Object.entries({ title: t(\"Title\", \"Titel\"), author: t(\"Author\", \"Autor\"), narrator: t(\"Narrator\", \"Sprecher\"), series: t(\"Series\", \"Reihe\"), genre: \"Genre\", language: t(\"Language\", \"Sprache\"), description: t(\"Description\", \"Beschreibung\") })) {\n      fields[k] = field(l, k === \"description\" ? \"textarea\" : \"text\");\n      fields[k].value = b.details[k] || \"\";\n    }\n    const cover = field(\"Cover (JPEG, PNG)\", \"file\");\n    const users = lib.users.filter((n) => !lib.readers.includes(n) || b.grants.includes(n)).map((name) => {\n      const box = field(name, \"checkbox\");\n      box.checked = b.grants.includes(name);\n      return { box, name };\n    });\n    btn(t(\"Save\", \"Speichern\"), async () => {\n      if (cover.files.length) await api(\"cover/\" + b.id, cover.files[0]);\n      await api(\"edit/\" + b.id, { ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.value])), grants: users.filter((x2) => x2.box.checked).map((x2) => x2.name) });\n      await load();\n    });\n    if (area === \"audio\") {\n      const add = field(t(\"Add chapters\", \"Kapitel hinzuf\\xFCgen\"), \"file\");\n      add.multiple = true;\n      add.onchange = run(() => upload(add.files, b.id));\n    }\n    btn(t(\"Delete\", \"L\\xF6schen\"), async () => {\n      if (confirm(t(\"Delete permanently?\", \"Endg\\xFCltig l\\xF6schen?\"))) {\n        await api(\"delete/\" + b.id, {});\n        await load();\n      }\n    });\n    btn(t(\"Back\", \"Zur\\xFCck\"), load);\n  }\n  async function openBook(b) {\n    main.replaceChildren();\n    active = b;\n    btn(t(\"Library\", \"Bibliothek\"), load);\n    const meta = b.details, d = b.data;\n    el(\"h2\", meta.title);\n    if (meta.cover) el(\"img\").src = \"/api/cover/\" + b.id;\n    el(\"p\", [meta.author, meta.narrator, meta.description].filter(Boolean).join(\"\\n\"));\n    d.marks = d.marks || [];\n    let queue = Promise.resolve();\n    function save() {\n      const data = JSON.parse(JSON.stringify(d));\n      queue = queue.then(() => api(\"progress/\" + b.id, data)).catch((e) => say(e.message));\n      return queue;\n    }\n    const marks = el(\"div\");\n    function markList(action) {\n      marks.replaceChildren();\n      for (const m of d.marks) btn(m.label, () => action(m), marks);\n    }\n    if (area === \"audio\") {\n      let play = function(i2, at, auto) {\n        const f = files[i2];\n        if (!f) return;\n        started = false;\n        chapter.value = i2;\n        d.file = f.id;\n        d.time = at;\n        if (session && window.MediaMetadata) {\n          const artwork = meta.cover ? [{ src: new URL(\"/api/cover/\" + b.id, location.origin).href }] : [];\n          session.metadata = new MediaMetadata({ title: meta.title, artist: meta.author || \"\", album: f.name, artwork });\n        }\n        audio.src = \"/api/file/\" + f.id;\n        audio.onloadedmetadata = () => {\n          audio.currentTime = at;\n          audio.playbackRate = rate;\n          started = true;\n        };\n        if (auto) audio.play().catch((e) => say(e.message));\n      }, bind = function(enabled) {\n        if (!session) return;\n        for (const [key, fn] of Object.entries(actions)) {\n          try {\n            session.setActionHandler(key, enabled ? fn : null);\n          } catch {\n          }\n        }\n        if (!enabled) session.metadata = null;\n      }, persist = function() {\n        if (started) {\n          d.time = audio.currentTime;\n          save();\n        }\n      }, expired = function() {\n        if (!timer || Date.now() < timer) return false;\n        timer = 0;\n        ended = true;\n        info.dataset.expired = \"1\";\n        audio.pause();\n        persist();\n        return true;\n      };\n      const audio = el(\"audio\");\n      audio.controls = true;\n      audio.preload = \"metadata\";\n      const files = b.files, chapter = select(files.map((f, i2) => [i2, f.name]), (i2) => play(+i2, 0, true));\n      const stamp = (s) => Math.floor(s / 60) + \":\" + String(Math.floor(s % 60)).padStart(2, \"0\");\n      el(\"p\", t(\"Duration \", \"Laufzeit \") + stamp(files.reduce((sum, f) => sum + f.seconds, 0)));\n      let timer = 0, ended = false, rate = 1, started = false;\n      const session = navigator.mediaSession;\n      const actions = {\n        play: () => audio.play().catch((e) => say(e.message)),\n        pause: () => audio.pause(),\n        nexttrack: () => play(+chapter.value + 1, 0, true),\n        previoustrack: () => play(+chapter.value - 1, 0, true),\n        seekbackward: (e) => audio.currentTime = Math.max(0, audio.currentTime - (e.seekOffset || 15)),\n        seekforward: (e) => audio.currentTime = Math.min(audio.duration || Infinity, audio.currentTime + (e.seekOffset || 15)),\n        seekto: (e) => {\n          if (Number.isFinite(e.seekTime)) audio.currentTime = e.seekTime;\n        }\n      };\n      bind(true);\n      audio.onerror = () => say(t(\"Cannot play this format or stream\", \"Format oder Stream nicht abspielbar\"));\n      audio.onended = () => {\n        if (!expired() && !ended && +chapter.value + 1 < files.length) play(+chapter.value + 1, 0, true);\n        else save();\n      };\n      for (const n of [-1, 1]) btn(n < 0 ? t(\"Previous\", \"Vorheriges\") : t(\"Next\", \"N\\xE4chstes\"), () => play(+chapter.value + n, 0, true));\n      for (const n of [-30, -15, 15, 30]) btn((n > 0 ? \"+\" : \"\") + n + \" s\", () => audio.currentTime = Math.max(0, audio.currentTime + n));\n      select([1, 0.5, 0.75, 1.25, 1.5, 1.75, 2].map((n) => [n, n + \"\\xD7\"]), (n) => {\n        rate = +n;\n        audio.playbackRate = rate;\n      });\n      const info = el(\"p\");\n      select([[0, t(\"Sleep timer \\xB7 off\", \"Sleep Timer \\xB7 aus\")], ...[5, 10, 15, 20, 30, 45, 60, 90, 120].map((n) => [n, n + \" min\"]), [-1, t(\"Chapter end\", \"Kapitelende\")], [-2, t(\"Custom\", \"Eigene Zeit\")]], (n) => {\n        if (n === \"-2\") n = Number(prompt(\"Minuten / Minutes\"));\n        delete info.dataset.expired;\n        timer = n > 0 ? Date.now() + n * 6e4 : 0;\n        ended = n === \"-1\";\n      });\n      audio.onplaying = () => {\n        if (!timer && info.dataset.expired) {\n          ended = false;\n          delete info.dataset.expired;\n        }\n      };\n      audio.ontimeupdate = expired;\n      const tick = setInterval(() => {\n        info.textContent = timer ? stamp(Math.max(0, (timer - Date.now()) / 1e3)) : \"\";\n        expired();\n      }, 1e3);\n      const sync = setInterval(() => {\n        if (!audio.paused) persist();\n      }, 1e4);\n      audio.onpause = persist;\n      window.onpagehide = persist;\n      stop = () => {\n        bind(false);\n        audio.onplaying = audio.ontimeupdate = audio.onended = audio.onerror = audio.onloadedmetadata = null;\n        clearInterval(tick);\n        clearInterval(sync);\n        audio.onpause = null;\n        window.onpagehide = null;\n        persist();\n        audio.pause();\n        audio.removeAttribute(\"src\");\n        audio.load();\n      };\n      const jump = (m) => play(Math.max(0, files.findIndex((f) => f.id === m.file)), m.time || 0, false);\n      btn(t(\"Bookmark\", \"Lesezeichen\"), () => {\n        d.marks.push({ file: d.file, time: audio.currentTime, label: +chapter.value + 1 + \" \\xB7 \" + stamp(audio.currentTime) });\n        markList(jump);\n        save();\n      });\n      markList(jump);\n      jump(d);\n    } else {\n      let style = function() {\n        Object.assign(text.style, { background: [\"#101319\", \"#fff\", \"#f5e5c4\"][prefs.tone], color: prefs.tone ? \"#18120c\" : \"#f8f8f8\", fontSize: prefs.size + \"px\", fontFamily: prefs.font, lineHeight: prefs.line, overflowY: \"auto\", maxHeight: d.scroll ? \"none\" : \"63vh\" });\n      };\n      const path = \"/api/file/\" + b.files[0].id;\n      if (b.files[0].name.toLowerCase().endsWith(\".pdf\")) link(t(\"Original PDF\", \"Original-PDF\"), path);\n      if (window.r2Portal && /\\.pdf$/i.test(b.files[0].name)) {\n        link(t(\"Offline download\", \"Offline-Download\"), path + \"?download=1\");\n        return;\n      }\n      let pages;\n      let n = d.page || 0, total = 1;\n      const prefs = d.style = d.style || { size: 18, font: \"serif\", line: 1.7, tone: 0 };\n      const text = el(\"div\");\n      text.id = \"reader\";\n      const mode = select([[0, t(\"Night\", \"Nacht\")], [1, t(\"Light\", \"Hell\")], [2, \"Sepia\"]], (v) => {\n        prefs.tone = +v;\n        style();\n        save();\n      });\n      mode.value = prefs.tone;\n      select([\"serif\", \"sans-serif\", \"monospace\"].map((v) => [v, v]), (v) => {\n        prefs.font = v;\n        style();\n        save();\n      }).value = prefs.font;\n      for (const k of [\"size\", \"line\"]) {\n        const slider = field(k === \"size\" ? t(\"Size\", \"Schriftgr\\xF6\\xDFe\") : t(\"Line spacing\", \"Zeilenabstand\"), \"range\");\n        slider.min = k === \"size\" ? 12 : 1;\n        slider.max = k === \"size\" ? 40 : 2.5;\n        slider.step = k === \"size\" ? 1 : 0.1;\n        slider.value = prefs[k];\n        slider.onchange = () => {\n          prefs[k] = +slider.value;\n          style();\n          save();\n        };\n      }\n      btn(t(\"Scroll / pages\", \"Scrollen / Seiten\"), () => {\n        d.scroll = !d.scroll;\n        style();\n        save();\n      });\n      const progress = el(\"p\"), toc = el(\"select\");\n      toc.onchange = run(() => read(+toc.value));\n      async function read(i2) {\n        if (i2 < 0) return;\n        if (window.r2Portal && !pages) pages = await window.r2Portal.bookPages(b.files[0]);\n        const data = pages ? pages(i2) : await api(\"file/\" + b.files[0].id + \"?page=\" + i2);\n        total = data.count;\n        n = i2;\n        d.page = i2;\n        text.textContent = data.text || \"\";\n        if (data.image) el(\"img\", \"\", text).src = \"data:image/jpeg;base64,\" + data.image;\n        if (!toc.options.length) for (let k = 0; k < total; k++) toc.add(new Option(String(k + 1), k));\n        toc.value = i2;\n        progress.textContent = i2 + 1 + \" / \" + total + \" \\xB7 \" + Math.round((i2 + 1) * 100 / total) + \"%\";\n        style();\n        text.scrollTop = d.offset || 0;\n        save();\n      }\n      const jump = (i2) => {\n        if (i2 >= 0 && i2 < total) {\n          d.offset = 0;\n          return read(i2);\n        }\n      };\n      btn(t(\"Previous\", \"Zur\\xFCck\"), () => jump(n - 1));\n      btn(t(\"Next\", \"Weiter\"), () => jump(n + 1));\n      let start = 0;\n      text.ontouchstart = (e) => start = e.touches[0].clientX;\n      text.ontouchend = (e) => {\n        const dx = e.changedTouches[0].clientX - start;\n        if (Math.abs(dx) > 65) run(() => jump(n - Math.sign(dx)))();\n      };\n      let delay;\n      text.onscroll = () => {\n        d.offset = text.scrollTop;\n        clearTimeout(delay);\n        delay = setTimeout(save, 700);\n      };\n      btn(t(\"Bookmark\", \"Lesezeichen\"), () => {\n        d.marks.push({ page: n, label: String(n + 1) });\n        markList((m) => jump(m.page));\n        save();\n      });\n      markList((m) => jump(m.page));\n      try {\n        await read(n);\n      } catch (e) {\n        say(e.message);\n      }\n    }\n    const downloads = el(\"details\");\n    el(\"summary\", t(\"Offline downloads\", \"Offline-Downloads\"), downloads);\n    for (const f of b.files) link(f.name, \"/api/file/\" + f.id + \"?download=1\", downloads);\n  }\n  function service() {\n    if (!window.r2Portal) btn(t(\"Connect\", \"Verbinden\"), async () => location.assign((await api(\"connect/\" + area, {})).url));\n    btn(t(\"Disconnect\", \"Konto trennen\"), async () => {\n      await api(\"disconnect/\" + area, {});\n      await load();\n    });\n    const q = field(t(\"Search\", \"Suche\"), \"search\");\n    const type = select([[\"video\", \"Videos\"], [\"channel\", t(\"Channels\", \"Kan\\xE4le\")], [\"playlist\", \"Playlists\"]], () => {\n    });\n    const call = (op, uri) => api(\"service/\" + area, { op, uri, q: q.value });\n    btn(t(\"Search\", \"Suchen\"), () => show(type.value));\n    for (const [op, label] of Object.entries({ subscriptions: t(\"Subscriptions\", \"Abos\"), likes: t(\"Liked videos\", \"Lieblingsvideos\"), playlists: \"Playlists\" })) btn(label, () => show(op));\n    const player = el(\"div\"), results = el(\"div\");\n    async function show(op) {\n      results.replaceChildren();\n      const rows = await call(op);\n      if (!rows.length) el(\"p\", t(\"No results\", \"Keine Treffer\"), results);\n      for (const r of rows) {\n        const card = el(\"article\", \"\", results);\n        if (r.image) {\n          const img = el(\"img\", \"\", card);\n          img.loading = \"lazy\";\n          img.src = r.image;\n        }\n        const d = el(\"div\", \"\", card);\n        el(\"strong\", r.title, d);\n        el(\"p\", r.description, d);\n        {\n          const { channelId, videoId, playlistId } = r.id;\n          if (channelId) link(\"YouTube\", \"https://www.youtube.com/channel/\" + encodeURIComponent(channelId), d);\n          else if (videoId || playlistId) btn(\"Play\", () => {\n            player.replaceChildren();\n            const frame = el(\"iframe\", \"\", player);\n            frame.allowFullscreen = true;\n            frame.style.cssText = \"width:100%;aspect-ratio:16/9;min-height:200px;border:none\";\n            frame.src = \"https://www.youtube-nocookie.com/embed/\" + (videoId ? encodeURIComponent(videoId) : \"videoseries?list=\" + encodeURIComponent(playlistId));\n            player.scrollIntoView();\n          }, d);\n        }\n      }\n    }\n  }\n  run(async () => {\n    const address = location.hash.slice(1);\n    if (address && [\"books\", \"audio\"].includes(area)) {\n      history.replaceState(null, \"\", location.pathname + location.search);\n      await api(\"device\", { address });\n    }\n    await load();\n  })();\n  async function discoverBooks(panel) {\n    const found = [];\n    try {\n      let cursor = \"\";\n      do {\n        if (!panel.isConnected) return;\n        const r = await api(\"objects?cursor=\" + encodeURIComponent(cursor));\n        found.push(...r.files);\n        cursor = r.cursor;\n      } while (cursor);\n    } catch {\n      el(\"p\", t(\"Unable to check Cloudflare files.\", \"Cloudflare-Dateien konnten nicht gepr\\xFCft werden.\"), panel);\n      btn(t(\"Try again\", \"Erneut versuchen\"), () => {\n        panel.replaceChildren();\n        return discoverBooks(panel);\n      }, panel);\n      return;\n    }\n    if (!found.length || !panel.isConnected) return;\n    el(\"h2\", t(\"Found in Cloudflare\", \"In Cloudflare gefunden\") + \" \\xB7 \" + found.length, panel);\n    el(\"p\", t(\"Selected books will be shared with everyone who has your library address. Originals remain in R2.\", \"Alle mit deiner Bibliotheksadresse k\\xF6nnen die ausgew\\xE4hlten B\\xFCcher lesen. Die Originale bleiben in R2.\"), panel);\n    const details = el(\"details\", \"\", panel);\n    el(\"summary\", t(\"Review selection\", \"Auswahl pr\\xFCfen\"), details);\n    const choices = found.map((file) => {\n      const box = field(file.key, \"checkbox\", details);\n      box.checked = true;\n      return { file, box };\n    });\n    const add = btn(t(\"Add selected books\", \"Auswahl \\xFCbernehmen\"), async () => {\n      const files = choices.filter((x2) => x2.box.checked).map((x2) => x2.file);\n      if (!files.length) return;\n      add.disabled = true;\n      try {\n        for (let i2 = 0; i2 < files.length; i2 += 20) {\n          say(i2 + \" / \" + files.length);\n          await api(\"objects\", { files: files.slice(i2, i2 + 20) });\n        }\n        sort = \"added\";\n        term = \"\";\n        say(t(\"Books added\", \"B\\xFCcher \\xFCbernommen\"));\n        await load();\n      } finally {\n        add.disabled = false;\n      }\n    }, panel);\n  }\n})();\n"

const bytes = s => new TextEncoder().encode(s)
const id = () => crypto.randomUUID()
const hex = b => Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')
const sha = async s => hex(await crypto.subtle.digest('SHA-256',bytes(s)))
function check(ok,status=400){if(!ok)throw new Response(null,{status})}
const json = x => Response.json(x)
const page = (data,type) => new Response(data,{headers:{'Content-Type':type+'; charset=utf-8'}})
const media = {mp3:'audio/mpeg',m4b:'audio/mp4',m4a:'audio/mp4',wav:'audio/wav',aac:'audio/aac',ogg:'audio/ogg',opus:'audio/ogg',flac:'audio/flac',pdf:'application/pdf',txt:'text/plain',epub:'application/epub+zip',fb2:'application/xml',cbz:'application/vnd.comicbook+zip'}
const ext = name => name.split('.').pop().toLowerCase()
const chunk = 8*1024*1024
async function read(bucket,key,fallback){
 const obj=await bucket.get(key)
 return obj ? obj.json() : fallback
}
// A failed compare-and-swap never replaces another upload's catalogue.
async function update(bucket,change){
 for(let attempt=0;attempt<5;attempt++){
  const obj=await bucket.get('v1/catalog')
  const books=obj?await obj.json():[]
  const value=change(books)
  const onlyIf=obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}
  if(await bucket.put('v1/catalog',JSON.stringify(books),{onlyIf}))return value
 }
 check(false,409)
}
async function route(req,env){
 const u=new URL(req.url),path=u.pathname,bucket=env.LIBRARY
 const post=req.method==='POST'
 check(post||['GET','HEAD'].includes(req.method),405)
 if(post){
  check(req.headers.get('X-MancStream')==='1'&&(!req.headers.has('Origin')||req.headers.get('Origin')===u.origin),403)
  const limit=path.startsWith('/api/upload/')?chunk:path.startsWith('/api/cover/')?5*1024**2:65536
  check(+req.headers.get('Content-Length')<=limit,413)
  if(!req.headers.has('Content-Length')){
   const chunks=[]
   let size=0
   for await(const part of req.body){
    size+=part.byteLength
    check(size<=limit,413)
    chunks.push(part)
   }
   req=new Request(req.url,{method:'POST',headers:req.headers,body:new Blob(chunks)})
  }
 }
 if(path==='/')return Response.redirect(u.origin+'/books?lang=de',302)
 const link=path.match(/^[/](providers|api[/]account|api[/]connect|api[/]disconnect|api[/]service|oauth)[/](youtube)([/]callback)?$/)
 if(link){
  check((link[1]==='oauth')===!!link[3],404)
  const action=link[3]?'callback':link[1].split('/').pop()
  check(post===['connect','disconnect','service'].includes(action),405)
  return provider(req,env,u,action,link[2])
 }
 if(/^[/]api[/](account|connect|disconnect|service)[/]/.test(path))check(false,404)
 if(['/audio','/books','/youtube'].includes(path))return page(html,'text/html')
 if(path==='/static/portal.css')return page(css,'text/css')
 if(path==='/static/portal.js')return page(portal,'text/javascript')
 check(path.startsWith('/api/'),404)
 check(bucket&&env.OWNER_SECRET?.length>=24,503)
 const key=await crypto.subtle.importKey('raw',bytes(env.OWNER_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const sign=async s=>hex(await crypto.subtle.sign('HMAC',key,bytes(s)))
 const eq=(x,y)=>typeof x==='string'&&bytes(x).length===bytes(y).length&&crypto.subtle.timingSafeEqual(bytes(x),bytes(y))
 const token=req.headers.get('cookie')?.match(/(?:^|; *)__Host-ms=([^;]+)/)?.[1]||''
 const [role,who,until,sig]=token.split('.')
 const valid=+until>Date.now()&&eq(sig,await sign([role,who,until].join('.')))
 const owner=valid&&role==='owner'
 async function cookie(role,user,age){
  const payload=[role,user,Date.now()+age*1000].join('.')
  const r=json(true)
  r.headers.set('Set-Cookie','__Host-ms='+payload+'.'+await sign(payload)+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age)
  return r
 }
 if(post&&path==='/api/login'){
  const d=await req.json()
  check(d.name==='owner'&&eq(d.password,env.OWNER_SECRET),401)
  return cookie('owner','owner',86400)
 }
 if(post&&path==='/api/device'){
  check(eq((await req.json()).address,await sign('library-read-v1')),403)
  if(owner)return json(true)
  return cookie('reader',valid?who:id(),7776000)
 }
 if(post&&path==='/api/logout')return cookie('none','none',0)
 check(valid,401)
 const [,,op,bid]=path.split('/')
 if(post&&op!=='progress')check(owner,403)
 if(post&&op==='upload')return upload(req,bucket,bid,u)
 const books=await read(bucket,'v1/catalog',[])
 if(op==='objects'){
  check(owner,403)
  if(post)return registerObjects(req,bucket)
  const cursor=u.searchParams.get('cursor')||undefined
  const listing=await bucket.list({cursor,limit:500})
  const known=new Set(books.flatMap(b=>b.files.map(f=>f.source)))
  const files=listing.objects.filter(o=>eligible(o.key)&&o.size&&!known.has(o.key))
    .map(o=>({key:o.key,etag:o.etag}))
  return json({files,cursor:listing.truncated?listing.cursor:null})
 }
 if(!post&&op==='library'){
  const progress=await read(bucket,'v1/progress/'+who,{})
  return json({owner,guest:!owner,name:owner?'owner':'',users:[],readers:[],address:owner?u.origin+'#'+await sign('library-read-v1'):undefined,
    books:books.map(b=>({...b,files:b.files.map(({source,etag,...f})=>f),data:{},grants:[],...progress[b.id]}))})
 }
 if(!post&&op==='file'){
  const file=books.flatMap(b=>b.files).find(f=>f.id===bid)
  check(file,404)
  return serve(req,bucket,file,u)
 }
 const b=books.find(b=>b.id===bid)
 check(b,404)
 if(post&&op==='progress'){
  const data=await req.json(),name='v1/progress/'+who
  check(data&&typeof data==='object'&&!Array.isArray(data))
  for(let n=0;n<4;n++){
   const prior=await bucket.get(name),all=prior?await prior.json():{}
   all[bid]={data,stamp:Date.now()}
   if(await bucket.put(name,JSON.stringify(all),{onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:'*'}}))return json(true)
  }
  check(false,409)
 }
 if(op==='cover'){
  const name='v1/covers/'+bid
  if(!post){
   const obj=await bucket.get(name);check(obj,404)
   return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata.contentType}})
  }
  const data=await req.arrayBuffer(),a=new Uint8Array(data)
  const png=a[0]===137&&a[1]===80&&a[2]===78&&a[3]===71
  check(png||(a[0]===255&&a[1]===216&&a[2]===255),415)
  await bucket.put(name,data,{httpMetadata:{contentType:png?'image/png':'image/jpeg'}})
  await update(bucket,list=>{list.find(x=>x.id===bid).details.cover=true})
  return json(true)
 }
 if(post&&op==='edit'){
  const d=await req.json()
  await update(bucket,list=>{
   const entry=list.find(x=>x.id===bid);check(entry,404)
   for(const k of ['title','author','narrator','description','series','genre','language'])
    if(typeof d[k]==='string')entry.details[k]=d[k].slice(0,8000)
  })
  return json(true)
 }
 if(post&&op==='delete'){
  const removed=await update(bucket,list=>{
   const idx=list.findIndex(x=>x.id===bid);check(idx>=0,404)
   return list.splice(idx,1)[0]
  })
  const keys=['v1/covers/'+bid,...removed.files.filter(f=>!f.source).map(f=>'v1/media/'+f.id)]
  while(keys.length)await bucket.delete(keys.splice(0,500))
  return json(true)
 }
 check(false,404)
}
async function upload(req,bucket,uid,url){
 if(!uid){
  const {name,size,folder='',book='',modified,seconds=0}=await req.json()
  check(typeof name==='string'&&name.length<=512&&Object.hasOwn(media,ext(name))&&Number.isSafeInteger(size)&&size>0&&size<=64*1024**3,415)
  check(typeof folder==='string'&&typeof book==='string')
  const kind=media[ext(name)].startsWith('audio/')?'audio':'books'
  if(book)check(kind==='audio'&&(await read(bucket,'v1/catalog',[])).some(b=>b.id===book&&b.kind===kind))
  uid=await sha(JSON.stringify([name,size,folder,book,modified]))
  const key='v1/jobs/'+uid
  const prior=await read(bucket,key)
  if(prior)return json({id:uid,offset:prior.offset,chunk})
  const fid=id(),object='v1/media/'+fid
  const multi=size>chunk?await bucket.createMultipartUpload(object):null
  const job={name,size,folder,book,kind,fid,seconds:Number(seconds)||0,uploadId:multi?.uploadId,offset:0,parts:[],hashes:[]}
  if(!await bucket.put(key,JSON.stringify(job),{onlyIf:{etagDoesNotMatch:'*'}})){
   if(multi)await multi.abort()
   check(false,409)
  }
  return json({id:uid,offset:0,chunk})
 }
 check(/^[0-9a-f]{64}$/.test(uid))
 const key='v1/jobs/'+uid,prior=await bucket.get(key)
 check(prior,409)
 const job=await prior.json(),object='v1/media/'+job.fid
 const {name,size,folder,kind,book,fid,seconds}=job
 const body=await req.arrayBuffer()
 check(+url.searchParams.get('offset')===job.offset&&body.byteLength===Math.min(chunk,size-job.offset),409)
 job.hashes.push(hex(await crypto.subtle.digest('SHA-256',body)))
 job.offset+=body.byteLength
 if(job.uploadId){
  const multi=bucket.resumeMultipartUpload(object,job.uploadId)
  if(job.offset===size&&(await bucket.head(object))?.size!==size){
   job.parts.push(await multi.uploadPart(job.parts.length+1,body))
   await multi.complete(job.parts)
  }else if(job.offset<size){
   job.parts.push(await multi.uploadPart(job.parts.length+1,body))
   check(await bucket.put(key,JSON.stringify(job),{onlyIf:{etagMatches:prior.etag}}),409)
   return json({offset:job.offset})
  }
 }else await bucket.put(object,body)
 const digest=await sha(job.hashes.join(''))
 const result=await update(bucket,list=>{
  for(const entry of list){
   const f=entry.files.find(f=>f.digest===digest)
   if(f)return {duplicate:true,book:entry.id,discard:f.id!==fid}
  }
  let entry=book?list.find(x=>x.id===book):kind==='audio'&&folder&&list.find(x=>x.folder===folder&&x.kind==='audio')
  if(book)check(entry&&entry.kind==='audio',409)
  if(!entry){
   const title=(kind==='audio'&&folder?folder.split('/').pop():name.replace(/\.[^.]+$/,''))
   entry={id:id(),kind,folder,added:Date.now(),details:{title},files:[]}
   list.unshift(entry)
  }
  entry.files.push({id:fid,name,seconds,size,digest})
  entry.files.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}))
  return {book:entry.id}
 })
 if(result.discard)await bucket.delete(object)
 await bucket.delete(key)
 return json(result)
}

async function serve(req,bucket,file,u){
 const type=media[ext(file.name)],size=file.size
 const headers=new Headers({'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':String(size)})
 if(u.searchParams.has('download')||['epub','cbz','fb2'].includes(ext(file.name)))
  headers.set('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name))
 const r=req.headers.get('Range')
 let range
 if(r){
  const m=/^bytes=(\d*)-(\d*)$/.exec(r)
  const start=m?.[1]?+m[1]:Math.max(0,size-Number(m?.[2]))
  const end=m?.[1]&&m[2]?Math.min(+m[2],size-1):size-1
  if(!(start<=end))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
  range={offset:start,length:end-start+1}
  headers.set('Content-Range','bytes '+start+'-'+end+'/'+size)
  headers.set('Content-Length',String(range.length))
 }
 const obj=req.method==='HEAD'?null:await bucket.get(file.source||'v1/media/'+file.id,{...(range?{range}:{}),...(file.source?{onlyIf:{etagMatches:file.etag}}:{})})
 check(req.method==='HEAD'||obj,404)
 if(obj)check(obj.body,409)
 return new Response(obj?.body||null,{status:range?206:200,headers})
}
export default {
 async fetch(req,env){
  let r
  try{r=await route(req,env)}
  catch(e){r=e instanceof Response?e:new Response(null,{status:e instanceof SyntaxError?400:503})}
  const out=new Response(r.body,r)
  out.headers.set('Cache-Control','private, no-store')
  out.headers.set('Referrer-Policy','no-referrer')
  out.headers.set('X-Content-Type-Options','nosniff')
  out.headers.set('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'")
  if(['/youtube'].includes(new URL(req.url).pathname)){
   out.headers.set('Referrer-Policy','strict-origin')
   out.headers.set('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'; img-src 'self' https:; object-src 'none'; base-uri 'none'")
  }
  return out
 }
}

// Provider cookies cannot authenticate to the library or to another provider.
async function provider(req,env,u,op,name){
 const prefix=name.toUpperCase()
 const client=env[prefix+'_ID'],secret=env[prefix+'_SECRET']
 const enabled=Boolean(client&&secret&&env.OWNER_SECRET?.length>=24)
 if(op==='providers'){
  const r=json({enabled})
  r.headers.set('Access-Control-Allow-Origin','*')
  return r
 }
 if(!enabled&&op==='account')return json({enabled})
 check(enabled,503)
 const redirect_uri=u.origin+'/oauth/'+name+'/callback'
 const authorize='https://accounts.google.com/o/oauth2/v2/auth'
 const tokenUrl='https://oauth2.googleapis.com/token'
 const base='https://www.googleapis.com/youtube/v3/'
 const cookieName='__Host-ms-'+name
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',bytes('oauth/'+name+'/'+env.OWNER_SECRET)),{name:'AES-GCM'},false,['encrypt','decrypt'])
 async function store(r,data){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes(JSON.stringify(data))))
  const value=btoa(String.fromCharCode(...iv,...ciphertext))
  check(value.length<3950,502)
  r.headers.append('Set-Cookie',cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(data?2592000:0))
  return r
 }
 let session={}
 const cookie=req.headers.get('cookie')?.split(/;\s*/).find(x=>x.startsWith(cookieName+'='))
 if(cookie){
  try{
   const raw=Uint8Array.from(atob(cookie.slice(cookieName.length+1)),x=>x.charCodeAt(0))
   session=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},key,raw.slice(12))))||{}
  }catch{}
 }
 if(op==='account')return json({enabled,linked:!!session.access&&(session.expires>Date.now()||!!session.refresh)})
 if(op==='disconnect')return store(json(true),null)
 if(op==='connect'){
  const state=id(),verifier=id()+id()
  const scope='https://www.googleapis.com/auth/youtube.readonly'
  const challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(verifier))))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
  const params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri,scope,state,code_challenge:challenge,code_challenge_method:'S256'})
  {params.set('access_type','offline');params.set('prompt','consent')}
  return store(json({url:authorize+'?'+params}),{state,verifier,until:Date.now()+600000})
 }
 async function exchange(params){
  const headers={'Content-Type':'application/x-www-form-urlencoded'}
  params.client_secret=secret
  params.client_id=client
  const r=await fetch(tokenUrl,{method:'POST',headers,body:new URLSearchParams(params),redirect:'error'})
  check(r.ok,401)
  const data=await r.json()
  check(data.access_token,502)
  return {access:data.access_token,refresh:data.refresh_token||session.refresh,expires:Date.now()+1000*(data.expires_in-60)}
 }
 if(op==='callback'){
  const code=u.searchParams.get('code')
  check(code&&session.until>Date.now()&&session.state===u.searchParams.get('state'),403)
  const data=await exchange({grant_type:'authorization_code',code,redirect_uri,code_verifier:session.verifier})
  return store(new Response(null,{status:303,headers:{Location:'/'+name}}),data)
 }
 check(session.access,401)
 let renewed=false
 if(session.expires<Date.now()){
  check(session.refresh,401)
  session=await exchange({grant_type:'refresh_token',refresh_token:session.refresh})
  renewed=true
 }
 const body=await req.json()
 const q=String(body.q||'').trim().slice(0,160)
 const action=body.op
 async function call(path,params={},method='GET',payload){
  const r=await fetch(base+path+'?'+new URLSearchParams(params),{method,redirect:'error',headers:{Authorization:'Bearer '+session.access,'Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined})
  check(r.ok,r.status)
  return r.status===204?{}:r.json()
 }
 let rows=[]
 {
  const opts={part:'snippet',maxResults:20}
  let data
  if(['subscriptions','playlists'].includes(action))data=await call(action,{...opts,mine:'true'})
  else if(action==='likes')data=await call('videos',{...opts,myRating:'like'})
  else {check(['video','channel','playlist'].includes(action)&&q);data=await call('search',{...opts,q,type:action})}
  rows=data.items.map(x=>{
   const s=x.snippet
   const ref=s.resourceId|| (typeof x.id==='object'?x.id:{[action==='playlists'?'playlistId':'videoId']:x.id})
   return {id:ref,title:s.title,description:s.description,image:s.thumbnails?.medium?.url}
  })
 }
 return renewed?store(json(rows),session):json(rows)
}

// Raw bucket objects stay private until the owner selects them for the catalogue.
function eligible(key){
 return typeof key==='string'&&!key.startsWith('v1/')&&!key.split('/').some(x=>x.startsWith('.')||x==='__MACOSX')&&
   /[.](epub|pdf|txt|fb2|cbz)$/i.test(key)
}
async function registerObjects(req,bucket){
 const {files}=await req.json()
 check(Array.isArray(files)&&files.length>0&&files.length<=20)
 const entries=[]
 for(let i=0;i<files.length;i+=4){
  const batch=files.slice(i,i+4)
  check(batch.every(f=>eligible(f?.key)))
  const objects=await Promise.all(batch.map(f=>bucket.head(f.key)))
  for(const [j,obj] of objects.entries()){
   check(obj?.size&&obj.etag===batch[j].etag,409)
   const name=obj.key.split('/').pop()
   entries.push({id:id(),kind:'books',added:Date.now(),details:{title:name.replace(/[.][^.]+$/,'')},
    files:[{id:id(),name,size:obj.size,seconds:0,source:obj.key,etag:obj.etag}]})
  }
 }
 const added=await update(bucket,books=>{
  const known=new Set(books.flatMap(b=>b.files.map(f=>f.source)))
  const fresh=[]
  for(const entry of entries){
   const key=entry.files[0].source
   if(known.has(key))continue
   known.add(key)
   fresh.push(entry)
  }
  books.unshift(...fresh)
  return fresh.length
 })
 return json({added})
}
