"""
The data model split into entity clusters, one figure per cluster, sized for A4 bond paper.
    python build_a4_clusters.py

Writes into ./a4:
    svg/  one SVG per figure (159 mm wide: the text width of A4 with 1 inch margins)
    png/  the same figures at 300 dpi
    TMIS_Data_Model_v4_A4.pdf   every figure on its own A4 page, ready to print
    TMIS_Data_Model_v4_A4.docx  the same pages as a Word document (needs python-docx)

Tables, columns and clusters come from build_data_model.py, so edit them there. Every table is drawn in full.
Relationships inside a cluster are drawn as lines; a link to a table in another cluster is shown on the row as
"→ letter". The PDF and PNG files need Microsoft Edge or Chrome (to print) and PyMuPDF (pip install pymupdf).
"""
import heapq, html, os, shutil, subprocess, sys, tempfile, textwrap, time

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'a4')

_src = open(os.path.join(HERE, 'build_data_model.py'), encoding='utf-8').read()
_src = _src[:_src.index('# ───────────────────────── edges')]
M = {'__file__': os.path.join(HERE, 'build_data_model.py')}
exec(compile(_src, 'model', 'exec'), M)
TABLES, CLUSTERS, PARENT_COLORS = M['TABLES'], M['CLUSTERS'], M['PARENT_COLORS']
BY = {t['name']: t for t in TABLES}
HOME = {n: letter for letter, _, _, cols in CLUSTERS for col in cols for n in col}
COLOUR = {letter: colour for letter, _, colour, _ in CLUSTERS}

# user_id references drawn as relationships (the rest are badged FKu, as in the full diagram)
DRAW_USER = {('participant_profile', 'user_id'), ('agency_membership', 'user_id'),
             ('registration', 'user_id'), ('staffing', 'user_id'), ('user_session', 'user_id')}

# ── sizes, in drawing units ──
FIG_W, FIG_MAX_H = 159.0, 238.0           # millimetres on paper
W, ROWH, HDR, NOTE_LH = 248, 16, 24, 12
LM, GUT, G = 32, 72, 8
NAT_W = LM * 2 + W * 2 + GUT
TITLE_H, LEGEND_H, MIN_GAP, MAX_GAP = 56, 56, 32, 64
NAME_FS, TYPE_FS, NOTE_FS = 10.5, 10, 9
CW = 0.6                                   # width of one monospace character, in font sizes
MONO = "Consolas,'Cascadia Mono','DejaVu Sans Mono','Courier New',monospace"
SANS = "'Segoe UI','DejaVu Sans',Arial,sans-serif"
esc = html.escape


def up8(v): return -(-int(v) // G) * G


def notes(t):
    if not t['note']: return []
    out = []
    for para in t['note'].split('\n'):
        out += textwrap.wrap(para, int((W - 16) / (NOTE_FS * CW))) or ['']
    return out


def height(t):
    n = notes(t)
    return up8(HDR + ROWH * len(t['cols']) + (NOTE_LH * len(n) + 8 if n else 0))


def text(x, y, s, size, fill='#111827', font=MONO, weight=400, anchor=None, italic=False):
    extra = (f' text-anchor="{anchor}"' if anchor else '') + (' font-style="italic"' if italic else '')
    return f'<text x="{x}" y="{y}" font-family="{font}" font-size="{size}" font-weight="{weight}" fill="{fill}"{extra}>{esc(s)}</text>'


BADGES = {'PK': ('#fde68a', '#fde68a', '#78350f'), 'FK': ('#bfdbfe', '#bfdbfe', '#1e3a8a'),
          'FK*': ('#ffffff', '#3b82f6', '#1e3a8a'), 'FKu': ('#eff6ff', '#60a5fa', '#1e3a8a'),
          'UK': ('#e9d5ff', '#e9d5ff', '#581c87')}


def badge(x, y, label):
    fill, stroke, col = BADGES[label]
    return (f'<rect x="{x}" y="{y}" width="20" height="11.5" rx="2.5" fill="{fill}" stroke="{stroke}"/>'
            + text(x + 10, y + 8.8, label, 8.2, col, weight=700, anchor='middle'))


# ── routing ──
DX, DY = [1, 0, -1, 0], [0, 1, 0, -1]


def route(tables, edges, nat_h):
    nx, ny = NAT_W // G + 1, nat_h // G + 1
    blocked = [bytearray(ny) for _ in range(nx)]
    near = [bytearray(ny) for _ in range(nx)]
    for t, x, y, h in tables:
        for ix in range(max(0, (x - 16) // G), min(nx, (x + W + 16) // G + 1)):
            for iy in range(max(0, (y - 16) // G), min(ny, (y + h + 16) // G + 1)):
                cx, cy = ix * G, iy * G
                if x - G < cx < x + W + G and y - G < cy < y + h + G: blocked[ix][iy] = 1
                elif x - 2 * G < cx < x + W + 2 * G and y - 2 * G < cy < y + h + 2 * G: near[ix][iy] = 1
    for ix in range(nx):
        for iy in range(ny):
            if ix == 0 or ix == nx - 1 or iy * G < TITLE_H - G or iy * G > nat_h - LEGEND_H: blocked[ix][iy] = 1
    use = {0: {}, 1: {}}                    # 0 horizontal, 1 vertical: cell -> parents already using it

    def astar(start, sdir, goal, gdir, who):
        pq = [(0, 0, start[0], start[1], sdir)]
        best, prev = {(start[0], start[1], sdir): 0}, {}
        while pq:
            _, g, x, y, d = heapq.heappop(pq)
            if best.get((x, y, d), 1e18) < g: continue
            if (x, y) == goal and d == gdir:
                path, k = [(x, y)], (x, y, d)
                while k in prev:
                    k = prev[k]; path.append(k[:2])
                return path[::-1]
            for nd in range(4):
                if (nd + 2) % 4 == d: continue
                a, b = x + DX[nd], y + DY[nd]
                if not (0 <= a < nx and 0 <= b < ny) or blocked[a][b]: continue
                axis = 0 if nd in (0, 2) else 1
                own, other = use[axis].get((a, b), set()), use[1 - axis].get((a, b), set())
                cost = 1 + (7 if nd != d else 0) + (60 if own - {who} else 0) + (18 if other - {who} else 0) + (2 if near[a][b] else 0)
                if who in own: cost -= 0.6       # lines to the same parent share a trunk
                k, ng = (a, b, nd), g + cost
                if ng < best.get(k, 1e18):
                    best[k], prev[k] = ng, (x, y, d)
                    heapq.heappush(pq, (ng + 0.4 * (abs(a - goal[0]) + abs(b - goal[1])), ng, a, b, nd))
        return None

    for e in sorted(edges, key=lambda e: abs(e['cy'] - e['py']) + abs(e['cx'] - e['px'])):
        s = ((e['cx'] + e['cs'] * 16) // G, e['cy'] // G)
        goal = ((e['px'] + e['ps'] * 16) // G, e['py'] // G)
        path = astar(s, 0 if e['cs'] > 0 else 2, goal, 2 if e['ps'] > 0 else 0, e['parent'])
        if not path:
            print('  UNROUTED', e['child'], e['col'], file=sys.stderr); continue
        for i in range(1, len(path)):
            axis = 0 if path[i][1] == path[i - 1][1] else 1
            for cell in (path[i], path[i - 1]): use[axis].setdefault(cell, set()).add(e['parent'])
        pts = [(e['cx'], e['cy'])] + [(a * G, b * G) for a, b in path] + [(e['px'], e['py'])]
        out = [pts[0]]
        for i in range(1, len(pts) - 1):
            a, b, c = out[-1], pts[i], pts[i + 1]
            if b != a and (b[0] - a[0]) * (c[1] - b[1]) != (b[1] - a[1]) * (c[0] - b[0]): out.append(b)
        e['poly'] = out + [pts[-1]]


def hop_path(poly, others):
    d = f'M {poly[0][0]} {poly[0][1]}'
    for (x0, y0), (x1, y1) in zip(poly, poly[1:]):
        if y0 == y1 and x0 != x1:
            lo, hi, sg = min(x0, x1), max(x0, x1), 1 if x1 > x0 else -1
            xs = sorted({vx for vx, a, b in others if lo + 6 < vx < hi - 6 and min(a, b) < y0 < max(a, b)}, reverse=sg < 0)
            last = None
            for vx in xs:
                if last is not None and abs(vx - last) < 10: continue
                d += f' L {vx - 4 * sg} {y0} A 4 4 0 0 {1 if sg > 0 else 0} {vx + 4 * sg} {y0}'
                last = vx
        d += f' L {x1} {y1}'
    return d


# ── one cluster figure ──
def table_svg(t, x, y, h, here, parents):
    o = [f'<rect x="{x}" y="{y}" width="{W}" height="{h}" rx="3" fill="#ffffff" stroke="#94a3b8"/>',
         f'<path d="M {x} {y + HDR} L {x} {y + 3} Q {x} {y} {x + 3} {y} L {x + W - 3} {y} Q {x + W} {y} {x + W} {y + 3} L {x + W} {y + HDR} Z" fill="{COLOUR[HOME[t["name"]]]}"/>',
         text(x + 10, y + 16.5, t['name'], 12.5, '#ffffff', weight=700)]
    if t['name'] in parents:
        o.append(f'<circle cx="{x + W - 14}" cy="{y + HDR / 2}" r="5.2" fill="{PARENT_COLORS[t["name"]]}" stroke="#ffffff" stroke-width="1.6"/>')
    for i, c in enumerate(t['cols']):
        ry = y + HDR + i * ROWH
        if i % 2: o.append(f'<rect x="{x + 0.5}" y="{ry}" width="{W - 1}" height="{ROWH}" fill="#f1f5f9"/>')
        kinds, ref = [], None
        if c['pk']: kinds.append('PK')
        if c['fk'] == 'user' and (t['name'], c['name']) not in DRAW_USER:
            kinds.append('FKu')
        elif c['fk']:
            kinds.append('FK')
            if HOME[c['fk']] != here: ref = HOME[c['fk']]
        elif c['fkx']: kinds.append('FK*')
        if c['uk']: kinds.append('UK')
        bx = x + 5
        for k in kinds:
            o.append(badge(bx, ry + 2.3, k)); bx += 22
        nx0 = x + 5 + 22 * max(1, len(kinds)) + 3
        o.append(text(nx0, ry + 11.8, c['name'], NAME_FS, weight=700 if c['pk'] else 400, italic=c['null']))
        o.append(text(x + W - 6, ry + 11.8, c['type'], TYPE_FS, '#4b5563', anchor='end'))
        name_end = nx0 + len(c['name']) * NAME_FS * CW
        type_start = x + W - 6 - len(c['type']) * TYPE_FS * CW
        if ref:
            cx = type_start - 28
            if cx < name_end + 2: print('  tight row', t['name'], c['name'], round(name_end - cx), file=sys.stderr)
            o.append(f'<rect x="{cx}" y="{ry + 2.3}" width="23" height="11.5" rx="5.7" fill="{COLOUR[ref]}"/>')
            o.append(text(cx + 11.5, ry + 11, f'→{ref}', 9, '#ffffff', weight=700, anchor='middle'))
        elif type_start < name_end + 3:
            print('  tight row', t['name'], c['name'], round(name_end - type_start), file=sys.stderr)
    n = notes(t)
    if n:
        fy = y + HDR + ROWH * len(t['cols'])
        o.append(f'<line x1="{x}" y1="{fy}" x2="{x + W}" y2="{fy}" stroke="#cbd5e1"/>')
        o += [text(x + 8, fy + 12.5 + k * NOTE_LH, line, NOTE_FS, '#475569', italic=True) for k, line in enumerate(n)]
    return ''.join(o)


def legend(y):
    o = [f'<line x1="{LM - 16}" y1="{y}" x2="{NAT_W - LM + 16}" y2="{y}" stroke="#cbd5e1"/>']
    x, ly = LM - 16, y + 18
    for k, label in (('PK', 'primary key'), ('FK', 'foreign key'), ('FK*', 'agency_id → agency (A)'), ('FKu', 'user reference → user (A)'), ('UK', 'unique')):
        o.append(badge(x, ly - 9, k)); o.append(text(x + 24, ly, label, 9.5, '#374151', SANS))
        x += 24 + len(label) * 4.9 + 16
    ly += 20; x = LM - 16
    o.append(text(x, ly, 'italic', 9.5, '#374151', italic=True)); o.append(text(x + 38, ly, '= nullable', 9.5, '#374151', SANS)); x += 104
    o.append(f'<path d="M {x} {ly - 3.5} L {x + 30} {ly - 3.5} M {x + 8} {ly - 3.5} L {x} {ly - 8} M {x + 8} {ly - 3.5} L {x} {ly + 1} M {x + 23} {ly - 8} L {x + 23} {ly + 1}" stroke="#374151" stroke-width="1.4" fill="none"/>')
    o.append(text(x + 36, ly, 'many to one', 9.5, '#374151', SANS)); x += 112
    o.append(f'<path d="M {x} {ly - 3.5} L {x + 30} {ly - 3.5}" stroke="#374151" stroke-width="1.4" stroke-dasharray="5 3"/>')
    o.append(text(x + 36, ly, 'optional link', 9.5, '#374151', SANS)); x += 112
    o.append(f'<rect x="{x}" y="{ly - 9}" width="23" height="11.5" rx="5.7" fill="#334155"/>')
    o.append(text(x + 11.5, ly - 0.3, '→A', 9, '#ffffff', weight=700, anchor='middle'))
    o.append(text(x + 29, ly, 'parent table is in that cluster', 9.5, '#374151', SANS))
    return ''.join(o)


def wrap_svg(body, nat_h):
    scale = min(FIG_W / NAT_W, FIG_MAX_H / nat_h)
    w_mm, h_mm = NAT_W * scale, nat_h * scale
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w_mm:.2f}mm" height="{h_mm:.2f}mm" viewBox="0 0 {NAT_W} {nat_h}">'
           f'<rect width="{NAT_W}" height="{nat_h}" fill="#ffffff"/>{body}</svg>')
    return svg, w_mm, h_mm, NAME_FS * scale / 0.35278


def title(letter, name, colour, count):
    return (f'<rect x="{LM - 16}" y="8" width="30" height="30" rx="7" fill="{colour}"/>'
            + text(LM - 1, 29.5, letter, 18, '#ffffff', SANS, 700, 'middle')
            + text(LM + 24, 22, name, 17, '#0f172a', SANS, 700)
            + text(LM + 24, 37, f'TMIS logical data model · PostgreSQL · {count} entities', 10, '#64748b', SANS))


def figure(letter, name, colour, cols):
    heights = [[height(BY[n]) for n in col] for col in cols]
    body = max(sum(h) + MIN_GAP * (len(h) - 1) for h in heights)
    placed = []
    for ci, (col, hs) in enumerate(zip(cols, heights)):
        gap = MIN_GAP if len(col) < 2 else max(MIN_GAP, min(MAX_GAP, (body - sum(hs)) // (len(col) - 1) // G * G))
        y = TITLE_H
        for n, h in zip(col, hs):
            placed.append((BY[n], LM + ci * (W + GUT), y, h)); y += h + gap
    nat_h = up8(max(y + h for _, _, y, h in placed) + 16) + LEGEND_H
    pos = {t['name']: (x, y, h, 0 if x == LM else 1) for t, x, y, h in placed}

    edges = []
    for t, x, y, h in placed:
        for i, c in enumerate(t['cols']):
            p = c['fk']
            if not p or p not in pos or (p == 'user' and (t['name'], c['name']) not in DRAW_USER): continue
            px, py, _, pcol = pos[p]
            ccol = pos[t['name']][3]
            if ccol == pcol: cs = ps = -1 if ccol == 0 else 1          # same column: round the outer side
            else: cs, ps = (1, -1) if ccol < pcol else (-1, 1)         # across the middle
            edges.append(dict(child=t['name'], col=c['name'], parent=p, optional=c['null'], one=c['pk'] or c['uk'], cs=cs, ps=ps,
                              cx=x + (W if cs > 0 else 0), cy=y + HDR + i * ROWH + ROWH // 2,
                              px=px + (W if ps > 0 else 0), py=py + HDR + ROWH // 2))
    route(placed, edges, nat_h)

    o = [title(letter, name, colour, len(placed))]
    drawn = [e for e in edges if 'poly' in e]
    vsegs = [(e['parent'], (a[0], a[1], b[1])) for e in drawn for a, b in zip(e['poly'], e['poly'][1:]) if a[0] == b[0] and a[1] != b[1]]
    for e in sorted(drawn, key=lambda e: not e['optional']):
        dash = ' stroke-dasharray="5 3"' if e['optional'] else ''
        others = [v for p, v in vsegs if p != e['parent']]
        o.append(f'<path d="{hop_path(e["poly"], others)}" fill="none" stroke="{PARENT_COLORS[e["parent"]]}" stroke-width="1.7" stroke-linejoin="round"{dash}/>')
    for e in drawn:
        col, x, y, s = PARENT_COLORS[e['parent']], e['cx'], e['cy'], e['cs']
        if e['one']: o.append(f'<path d="M {x + s * 7} {y - 5} L {x + s * 7} {y + 5}" stroke="{col}" stroke-width="1.7"/>')
        else: o.append(f'<path d="M {x + s * 11} {y} L {x} {y - 5.5} M {x + s * 11} {y} L {x} {y + 5.5}" stroke="{col}" stroke-width="1.7" fill="none"/>')
        o.append(f'<path d="M {e["px"] + e["ps"] * 8} {e["py"] - 5.5} L {e["px"] + e["ps"] * 8} {e["py"] + 5.5}" stroke="{col}" stroke-width="1.7"/>')
    parents = {e['parent'] for e in drawn}
    o += [table_svg(t, x, y, h, letter, parents) for t, x, y, h in placed]
    o.append(legend(nat_h - LEGEND_H + 8))
    svg, w, h, pt = wrap_svg(''.join(o), nat_h)
    print(f'{letter} {name:42s} {len(placed)} tables  {len(drawn):2d} lines  {w:.0f} x {h:.0f} mm  column text {pt:.1f} pt')
    return svg, w, h


def overview():
    """The map of the clusters: which tables each one holds and which clusters it points to."""
    boxes = []
    for letter, name, colour, cols in CLUSTERS:
        names = [n for col in cols for n in col]
        refs = sorted({HOME[c['fk']] for n in names for c in BY[n]['cols']
                       if c['fk'] and HOME[c['fk']] != letter and not (c['fk'] == 'user' and (n, c['name']) not in DRAW_USER)})
        boxes.append((letter, name, colour, names, refs, up8(30 + 15 * len(names) + 30)))
    o = [title('0', 'Entity clusters', '#0f172a', len(TABLES)),
         text(LM - 16, TITLE_H + 8, 'The model is split into 11 clusters. Each has its own figure with every table and column.', 11, '#334155', SANS)]
    ys = [TITLE_H + 24, TITLE_H + 24]
    for i, (letter, name, colour, names, refs, h) in enumerate(boxes):
        ci = 0 if ys[0] <= ys[1] else 1
        x, y = LM - 16 + ci * (W + GUT - 16 + 16), ys[ci]
        bw = W + 32
        x = LM - 16 if ci == 0 else NAT_W - LM + 16 - bw
        o.append(f'<rect x="{x}" y="{y}" width="{bw}" height="{h}" rx="6" fill="#ffffff" stroke="{colour}" stroke-width="1.4"/>')
        o.append(f'<path d="M {x} {y + 26} L {x} {y + 6} Q {x} {y} {x + 6} {y} L {x + bw - 6} {y} Q {x + bw} {y} {x + bw} {y + 6} L {x + bw} {y + 26} Z" fill="{colour}"/>')
        o.append(text(x + 10, y + 17.5, f'{letter}   {name}', 12, '#ffffff', SANS, 700))
        o += [text(x + 12, y + 43 + 15 * k, n, 11) for k, n in enumerate(names)]
        o.append(text(x + 12, y + h - 10, 'Links to: ' + (', '.join(refs) if refs else 'no other cluster'), 9.5, '#64748b', SANS, italic=True))
        ys[ci] += h + 16
    nat_h = up8(max(ys) + 56)
    o.append(text(LM - 16, nat_h - 36, 'Not listed under “Links to”: agency_id (FK*) in most tables points to agency (A), and created_by,', 10, '#334155', SANS))
    o.append(text(LM - 16, nat_h - 20, 'updated_by and other user references (FKu) point to user (A).', 10, '#334155', SANS))
    svg, w, h, _ = wrap_svg(''.join(o), nat_h)
    return svg, w, h


# ── write ──
def slug(s): return '_'.join(''.join(ch if ch.isalnum() else ' ' for ch in s.split('(')[0]).split()).lower()


def find_browser():
    for p in (shutil.which('msedge'), shutil.which('chrome'), shutil.which('chromium'), shutil.which('google-chrome'),
              r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe', r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
              r'C:\Program Files\Google\Chrome\Application\chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'):
        if p and os.path.exists(p): return p
    return None


def print_pdf(browser, page, pdf, profile):
    """Headless Edge can stay open after writing the file, so wait for a complete PDF and then close it."""
    if os.path.exists(pdf): os.remove(pdf)
    proc = subprocess.Popen([browser, '--headless=new', '--disable-gpu', '--no-first-run', f'--user-data-dir={profile}',
                             '--no-pdf-header-footer', f'--print-to-pdf={pdf}', 'file:///' + page.replace(os.sep, '/')],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(180):                                # up to 90 seconds
            time.sleep(0.5)
            if os.path.exists(pdf):
                with open(pdf, 'rb') as f:
                    if b'%%EOF' in f.read()[-1024:]: return
        raise RuntimeError('the browser did not write the PDF')
    finally:
        if proc.poll() is None:
            if os.name == 'nt': subprocess.run(['taskkill', '/T', '/F', '/PID', str(proc.pid)], capture_output=True)
            else: proc.kill()
        time.sleep(1)


def write_docx(figs):
    """One figure per A4 page with 1 inch margins, using the 300 dpi images."""
    try:
        from docx import Document
        from docx.shared import Mm
    except ImportError:
        print('Word file skipped: pip install python-docx'); return
    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Mm(210), Mm(297)
    page.top_margin = page.bottom_margin = page.left_margin = page.right_margin = Mm(25.4)
    for i, (fname, (_, w, _h)) in enumerate(figs):
        p = doc.paragraphs[0] if i == 0 and doc.paragraphs else doc.add_paragraph()
        f = p.paragraph_format
        f.space_before = f.space_after = 0
        f.line_spacing = 1.0
        f.alignment = 1                                    # centred
        f.page_break_before = i > 0
        shape = p.add_run().add_picture(os.path.join(OUT, 'png', fname + '.png'), width=Mm(w))
        shape._inline.docPr.set('descr', 'TMIS logical data model: ' + fname.replace('_', ' '))
    path = os.path.join(OUT, 'TMIS_Data_Model_v4_A4.docx')
    doc.save(path)
    print('Word ->', path)


def main():
    for d in ('svg', 'png'):
        shutil.rmtree(os.path.join(OUT, d), ignore_errors=True)
        os.makedirs(os.path.join(OUT, d))
    figs = [('0_entity_clusters', overview())]
    figs += [(f'{letter}_{slug(name)}', figure(letter, name, colour, cols)) for letter, name, colour, cols in CLUSTERS]
    for fname, (svg, _, _) in figs:
        open(os.path.join(OUT, 'svg', fname + '.svg'), 'w', encoding='utf-8').write(svg)
    print(len(figs), 'SVG figures ->', os.path.join(OUT, 'svg'))

    browser = find_browser()
    if not browser:
        print('PDF and PNG skipped: Microsoft Edge or Chrome was not found'); return
    top = 25.4
    pages = ''.join(f'<div class="page"><div style="position:absolute;top:{top}mm;left:{(210 - w) / 2:.2f}mm;width:{w:.2f}mm;height:{h:.2f}mm">{svg}</div></div>'
                    for _, (svg, w, h) in figs)
    doc = ('<!doctype html><meta charset="utf-8"><title>TMIS logical data model</title><style>@page{size:A4;margin:0}html,body{margin:0}'
           '.page{position:relative;width:210mm;height:296.8mm;overflow:hidden;break-after:page}.page:last-child{break-after:auto}svg{display:block}</style>' + pages)
    pdf = os.path.join(OUT, 'TMIS_Data_Model_v4_A4.pdf')
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        page = os.path.join(tmp, 'figures.html')
        open(page, 'w', encoding='utf-8').write(doc)
        print_pdf(browser, page, pdf, os.path.join(tmp, 'profile'))
    print('PDF ->', pdf)
    try:
        import pymupdf
    except ImportError:
        print('PNG skipped: pip install pymupdf'); return
    pt = 72 / 25.4
    book = pymupdf.open(pdf)
    assert len(book) == len(figs), (len(book), len(figs))
    for page, (fname, (_, w, h)) in zip(book, figs):
        clip = pymupdf.Rect((210 - w) / 2 * pt, top * pt, (210 + w) / 2 * pt, (top + h) * pt)
        page.get_pixmap(dpi=300, clip=clip, alpha=False).save(os.path.join(OUT, 'png', fname + '.png'))
    print(len(figs), 'PNG figures ->', os.path.join(OUT, 'png'))
    write_docx(figs)


if __name__ == '__main__':
    main()
