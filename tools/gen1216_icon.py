#!/usr/bin/env python3
"""Generate docs/plans/1216-icon.svg (12/16 Caoling trail icon).

Herd keyframes are computed so legs move only while the buffalo walk, and heads
nod while walking and drop to the grass during the two grazing stops.
"""
import sys

T = 50.0  # seconds for one herd crossing
# Herd x offsets (local units) at keyframe percents: walk, stop, walk, stop, walk.
HERD = [(0, -121), (38.2, 0), (50.2, 0), (66.4, 50), (78.4, 50), (100, 117)]
WALKS = [(0, 38.2), (50.2, 66.4), (78.4, 100)]
STOPS = [(38.2, 50.2), (66.4, 78.4)]


def fmt(v):
    s = f"{v:.2f}".rstrip('0').rstrip('.')
    return s if s not in ('-0', '') else '0'


def keyframes(name, pts, prop=lambda v: f"rotate({fmt(v)}deg)"):
    pts = sorted(dict((round(p, 2), v) for p, v in pts).items())
    body = ' '.join(f"{fmt(p)}% {{ transform: {prop(v)}; }}" for p, v in pts)
    return f"    @keyframes {name} {{ {body} }}\n"


def swing(period, amp, sign=1, nod=0.0):
    """Alternating rotation during walks, rest at 0 (or nod) during stops."""
    half = period / 2 / T * 100
    pts = []
    for a, b in WALKS:
        pts.append((a, nod * 0))
        k, p = 0, a + half / 2
        while p < b - half / 2:
            pts.append((p, sign * amp * (1 if k % 2 == 0 else -1) + nod))
            p += half
            k += 1
        pts.append((b, 0))
    return pts


def head(graze_stops, look_stops, amp=4):
    pts = swing(1.2, amp)
    for a, b in graze_stops:
        pts += [(a + 1.4, 46)]
        p, k = a + 2.2, 0
        while p < b - 2.2:
            pts.append((p, 44 if k % 2 else 48))
            p += 0.9
            k += 1
        pts += [(b - 1.4, 46), (b, 0)]
    for a, b in look_stops:
        pts += [(a + 1.5, -12), (a + 4.5, -12), (a + 6, 6), (b - 3, 6), (b - 1.5, -8), (b, 0)]
    return pts


def mirror(left):
    right = [(-x, y) for x, y in reversed(left)]
    pts = left + right
    return 'M' + ' '.join(f"{fmt(x)} {fmt(y)}" for x, y in pts) + 'Z'


# Black kite from below, head toward -y: straight leading edge, fingered primaries, forked tail.
WING_L = [(-1.2, -1.6), (-4.5, -2.6), (-7.5, -2.9), (-10.2, -2.3), (-11.6, -1.7),
          (-11, -1.1), (-11.9, -0.7), (-10.9, -0.2), (-11.5, 0.4), (-10.3, 0.5),
          (-10.4, 1.1), (-9, 0.9), (-6.5, 1.6), (-3.5, 2.1), (-1.2, 2)]
BODY_L = [(0, -5.6), (-0.8, -5), (-1, -3.6), (-1.3, -1), (-1.2, 2.6), (-1, 3.4),
          (-2.2, 7.6), (-0.6, 7), (0, 7.4)]


def body_path():
    left = BODY_L
    right = [(-x, y) for x, y in reversed(left[:-1])]
    return 'M' + ' '.join(f"{fmt(x)} {fmt(y)}" for x, y in left + right[1:]) + 'Z'


def eagle(idx, cx, cy, r, period, ccw, scale, delay, drift):
    turn = '' if ccw else ' rotate(180)'
    return f'''    <g transform="translate({cx} {cy})"><g class="drift d{idx}"><g transform="scale(1 .5)"><g class="orbit o{idx}"><g transform="translate({r} 0){turn} scale({scale} {fmt(scale * 2)})">
      <path class="wings w{idx}" d="{mirror(WING_L)}" fill="#33403a"/>
      <path d="{body_path()}" fill="#2a352f"/>
      <path d="M-.6 -2.4h1.2v1.4h-1.2Z" fill="#6c5c43"/>
    </g></g></g></g></g>
'''


def buffalo(prefix, horns, color, far, belly):
    """Water buffalo facing right, hooves on y=0. Leg and head groups pivot at their own origin."""
    leg = 'M-1.4 0L1.4 0L1.1 3.4L1.3 5.2L-1.1 5.2L-1 3.4Z'
    hoof = 'M-1.2 5.2h2.6v.8h-2.6Z'

    def legg(x, cls, fill):
        return (f'<g transform="translate({x} -6)"><g class="{prefix}{cls}">'
                f'<path d="{leg}" fill="{fill}"/><path d="{hoof}" fill="#22231f"/></g></g>')

    horn = ('<path d="M2.2-3.4Q-1.6-4.6 -4.8-4Q-7-3.6 -7.6-5.4Q-6-5 -4.6-5.6Q-1.2-6.8 3-4.2Z" fill="#a9a18b"/>'
            '<path d="M3-3Q-.8-3.6 -4-2.8Q-6.4-2.4 -7.2-4Q-5.4-3.8 -4-4.4Q-.4-5.6 3.6-3.8Z" fill="#ddd6c1"/>') if horns else \
        '<path d="M2.6 -2.6l-1.6-1.6 1.4.4Z" fill="#bdb6a0"/>'
    return f'''
        {legg(-9.4, 'b', far)}{legg(8.6, 'a', far)}
        <g transform="translate(-13.6 -12.4)"><g class="{prefix}tail"><path d="M0 0Q-2.6 3.4 -1.6 8.4" fill="none" stroke="{color}" stroke-width="1.1" stroke-linecap="round"/><path d="M-1.6 7.6q-1 1.6 0 2.6q1-1 0-2.6Z" fill="#22231f"/></g></g>
        <path d="M-14-8Q-15-13.2 -10-14.2Q-2-15.6 6-14.6Q10-16.6 13.2-14Q15.4-11.6 14.6-8.4Q13.2-4.8 9-5Q2-4 -5-4.6Q-11-4.8 -13.6-6.6Z" fill="{color}"/>
        <path d="M-9-5.2Q0-3.6 9-5.3Q0-6.2 -9-5.2Z" fill="{belly}"/>
        <path d="M-12-11Q-8-13.8 -2-13.6" fill="none" stroke="{belly}" stroke-width=".6" opacity=".6"/>
        {legg(-6.8, 'a', color)}{legg(11, 'b', color)}
        <g transform="translate(12.4 -11.6)"><g class="{prefix}head">
          <path d="M-3.6-3.2Q0-4.2 2.6-3.4L4-3.2Q6-2.4 8.4 1.2Q9.4 3 8.8 4.2Q8 5 6.6 4.6Q4.6 3.6 2.6 3.8Q-.6 4.6 -3.6 4Z" fill="{color}"/>
          <path d="M7.6 2.4Q9.4 2.8 8.9 4.1Q8 4.9 6.8 4.5Z" fill="#6f6d62"/>
          {horn}
          <path d="M1.6-2.2L-1.4-.8L1.4-.6Z" fill="#2c2d29"/>
          <circle cx="5.2" cy="-1.1" r=".45" fill="#e8e1cb"/>
        </g></g>'''


# Cursive 虎 as on the Caoling Tiger stele: two dabs at the top, a long left stroke
# with a hooked foot, and a looping right stroke that ends in a long tail. Box 20 x 44.
TIGER = [
    ('M8.6 3.4Q11 1.6 14.4 2.6', 1.9),
    ('M10.6 .6Q10.2 3.4 10.8 6', 1.7),
    ('M5.8 9Q4.4 20 5.2 31Q5.6 37 3.4 41.4Q2.4 42.6 1.6 41.6', 2.3),
    ('M8.6 9.4Q16.6 8.2 16.2 13.6Q15.8 18.4 9.8 19.6Q16.4 20.4 16 26.4Q15.6 31.4 11.4 31.6Q8.6 31.4 9 28.8Q9.6 26.4 13 27.4Q16 28.6 15.2 35Q14.6 39.6 13.4 43.2', 2.3),
    ('M8.8 9.6Q8.4 14 9.8 19.6', 1.4),
]


def tiger_glyph():
    return '\n'.join(
        f'        <path d="{d}" fill="none" stroke="#3a352c" stroke-width="{w + .5}" stroke-linecap="round" stroke-linejoin="round"/>'
        for d, w in TIGER)


def main(out):
    css = []
    css.append(keyframes('herd', HERD, lambda v: f"translateX({fmt(v)}px)"))
    css.append(keyframes('leg-a', swing(1.2, 13)))
    css.append(keyframes('leg-b', swing(1.2, 13, -1)))
    css.append(keyframes('calf-leg-a', swing(0.9, 15)))
    css.append(keyframes('calf-leg-b', swing(0.9, 15, -1)))
    def neck(v):
        # Grazing drops the neck as well as tipping the head, so the muzzle reaches the grass.
        drop = max(0.0, v) / 46 * 2.4
        return f"translate({fmt(drop * .2)}px,{fmt(drop)}px) rotate({fmt(v)}deg)"
    css.append(keyframes('cow-head', head(STOPS, []), neck))
    css.append(keyframes('calf-head', head(STOPS[1:], STOPS[:1], 6), neck))
    anim = ['.herd', '.cow-a', '.cow-b', '.calf-a', '.calf-b', '.cow-head', '.calf-head',
            '.cow-tail', '.calf-tail', '.sway', '.cloud', '.orbit', '.drift', '.wings']
    still = ','.join(':root:target ' + a for a in anim)
    reduced = ','.join(anim)
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" id="still" viewBox="0 -18 180 164">
  <title>草嶺古道埡口的虎字碑與「雄鎮蠻煙」碑、涼亭、遠方的龜山島、三隻盤旋的老鷹、隨風擺動的芒草，以及在草原上邊走邊吃草的水牛母子</title>
  <style>
    .herd {{ animation: herd {fmt(T)}s ease-in-out -6s infinite; }}
    .cow-a {{ animation: leg-a {fmt(T)}s ease-in-out -6s infinite; }}
    .cow-b {{ animation: leg-b {fmt(T)}s ease-in-out -6s infinite; }}
    .calf-a {{ animation: calf-leg-a {fmt(T)}s ease-in-out -6s infinite; }}
    .calf-b {{ animation: calf-leg-b {fmt(T)}s ease-in-out -6s infinite; }}
    .cow-head {{ animation: cow-head {fmt(T)}s ease-in-out -6s infinite; }}
    .calf-head {{ animation: calf-head {fmt(T)}s ease-in-out -6s infinite; }}
    .cow-tail {{ animation: swish 2.3s ease-in-out infinite alternate; }}
    .calf-tail {{ animation: swish 1.5s ease-in-out -.7s infinite alternate; }}
    .sway {{ animation: sway 3.4s ease-in-out infinite alternate; }}
    .sway.b {{ animation-duration: 2.7s; animation-delay: -1.2s; }}
    .sway.c {{ animation-duration: 4.1s; animation-delay: -2.3s; }}
    .cloud {{ animation: cloud 38s linear -14s infinite; }}
    .orbit {{ animation: orbit 16s linear infinite; }}
    .o2 {{ animation-duration: 12s; animation-direction: reverse; animation-delay: -5s; }}
    .o3 {{ animation-duration: 21s; animation-delay: -11s; }}
    .drift {{ animation: drift 23s ease-in-out infinite alternate; }}
    .d2 {{ animation-duration: 17s; animation-delay: -8s; }}
    .d3 {{ animation-duration: 29s; animation-delay: -19s; }}
    .wings {{ animation: flap 9s ease-in-out infinite; }}
    .w2 {{ animation-duration: 7s; animation-delay: -3s; }}
    .w3 {{ animation-duration: 13s; animation-delay: -6s; }}
{''.join(css)}    @keyframes swish {{ from {{ transform: rotate(-8deg); }} to {{ transform: rotate(15deg); }} }}
    @keyframes sway {{ from {{ transform: rotate(-5deg); }} to {{ transform: rotate(7deg); }} }}
    @keyframes cloud {{ from {{ transform: translateX(-70px); }} to {{ transform: translateX(150px); }} }}
    @keyframes orbit {{ from {{ transform: rotate(0deg); }} to {{ transform: rotate(360deg); }} }}
    @keyframes drift {{ from {{ transform: translate(-9px,2px); }} to {{ transform: translate(9px,-2px); }} }}
    @keyframes flap {{ 0%,82%,100% {{ transform: scaleX(1); }} 85.5% {{ transform: scaleX(.62); }} 89% {{ transform: scaleX(1.03); }} 92.5% {{ transform: scaleX(.62); }} 96% {{ transform: scaleX(1); }} }}
    {still} {{ animation: none; }}
    @media (prefers-reduced-motion: reduce) {{
      {reduced} {{ animation: none; }}
    }}
  </style>
  <defs>
    <clipPath id="frame"><path d="M10 68Q0 30 20 8Q40-14 80-15Q126-18 152 6Q174 26 172 68Q172 108 152 126Q122 146 80 144Q36 142 18 118Q8 98 10 68Z"/></clipPath>
    <!-- One silvergrass stem: stalk, two blades and a pale plume. The base sits at 0,0. -->
    <g id="stem">
      <path d="M0 0Q-2-18 3-34" fill="none" stroke="#557a45" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M0 0q-9-8-12-20q7 8 12 20Zm0-2q8-7 13-18q-9 7-13 18Z" fill="#5d8a55"/>
      <path d="M3-34q-1-12 11-20q0 6-4 11q5-3 9-2q-7 3-10 8q-3 4-6 3Z" fill="#f6ecd2" stroke="#d6c59c" stroke-width=".35" stroke-linejoin="round"/>
    </g>
  </defs>
  <g clip-path="url(#frame)">
    <!-- Sky, low sun and a slow cloud -->
    <path d="M0-18h180v164H0Z" fill="#e3ede4"/>
    <circle cx="146" cy="12" r="9" fill="#e8c78d"/>
    <g class="cloud"><path d="M20 12q4-6 11-4q5-5 12 0q7 0 8 5q-16 3-31-1Z" fill="#fffdf0" opacity=".85"/></g>
    <!-- Three black kites riding thermals: each circles on a tilted orbit that drifts with the wind -->
{eagle(1, 82, 4, 17, 16, False, .78, 0, 0)}{eagle(2, 120, 16, 11, 12, True, .6, 0, 0)}{eagle(3, 58, 18, 21, 21, False, .5, 0, 0)}    <!-- Sea and Guishan Island: tail on the left, the twin-humped shell, a dip at the neck and the raised head -->
    <path d="M0 40h180v40H0Z" fill="#aecfc7"/>
    <path d="M100 40q5-.4 9-2.6q3-6.4 8-8.8q3.5-1.6 6 .6q3.5-2.2 6.5.6q3.5 3.4 5 7.8q1.5 1 3-.6q1.5-3.4 5-3.8q4-.2 5 3.2q.8 2.2 2.5 3.6Z" fill="#7da39a"/>
    <path d="M111 36.5q4-5.5 8.5-6.5q-3 3-4 7Zm29.5-1q2-2.5 5-2.2q-2.5 1-3.5 3.2Z" fill="#96b8ae"/>
    <path d="M70 46h12m40 6h16m-80 3h14" fill="none" stroke="#f2f6ea" stroke-width=".8" stroke-linecap="round" opacity=".8"/>
    <!-- Far ridge with the pass pavilion, which stands right behind the Tiger stele -->
    <path d="M0 62Q28 46 58 53Q92 40 126 56Q152 50 180 60v86H0Z" fill="#9dbf9a"/>
    <g transform="translate(0 2)">
      <path d="M22 50h20v2.4H22Z" fill="#c9c3ac"/>
      <path d="M24.5 43v7m7.5-7v7m7.5-7v7" fill="none" stroke="#f2e9ce" stroke-width="1.4"/>
      <path d="M18.5 43.6 32 33l13.5 10.6Z" fill="#8a4b34"/>
      <path d="M18.5 43.6h27" fill="none" stroke="#5c2f22" stroke-width="1.1" stroke-linecap="round"/>
      <path d="M32 33v-2.6" fill="none" stroke="#5c2f22" stroke-width=".9" stroke-linecap="round"/>
    </g>
    <!-- Meadow where the buffalo and her calf walk and graze -->
    <path d="M0 80Q40 64 86 73Q130 62 180 76v70H0Z" fill="#7fae7c"/>
    <path d="M12 84q8-3 16 0m40-8q7-2 13 0m54-3q7-2 14 0" fill="none" stroke="#6a9a69" stroke-width="1" stroke-linecap="round"/>
    <g transform="translate(79 87)"><g class="herd">
      <g transform="translate(-27 1) scale(.6)">{buffalo('calf-', False, '#56574f', '#3f403a', '#6a6a60')}
      </g>{buffalo('cow-', True, '#45463f', '#30312c', '#57584f')}
    </g></g>
    <!-- Near slope -->
    <path d="M0 104Q48 90 98 100Q140 92 180 102v44H0Z" fill="#5f9566"/>
    <!-- 雄鎮蠻煙: a long, low boulder with a flat sloping top, a recessed panel read right to left, and lichen -->
    <path d="M70 130Q66 113 75 104Q85 95 104 94L150 95Q166 97 172 108Q176 121 170 134H72Z" fill="#b7b2a1"/>
    <path d="M76 104Q86 97 104 96.4L150 97.4Q162 99 168 106Q150 101.6 104 101Q88 101 76 104Z" fill="#cfcabb"/>
    <path d="M70 130Q73 121 86 119L168 121Q173 127 170 134H72Z" fill="#8e8b7c"/>
    <path d="M70 130Q66 113 75 104Q79 100 84 98Q76 108 77 118Q78 126 82 132Z" fill="#9e9a89"/>
    <path d="M78 101q6-4 12-3q-3 4-8 5q-3 1-4-2Zm24 21q14-3 30 0q-15 1-30 0Zm50-21q8 2 13 7q-7-2-13-7Z" fill="#b5a83f" opacity=".75"/>
    <path d="M86 114q3 3 2 8m66-14q4 4 4 10" fill="none" stroke="#7d8f45" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>
    <path d="M104 101.6h54v14.6h-54Z" fill="#aaa593"/>
    <path d="M104 116.2v-14.6h54" fill="none" stroke="#86826f" stroke-width=".8"/>
    <path d="M158 101.6v14.6h-54" fill="none" stroke="#d2cdbd" stroke-width=".7"/>
    <text x="131.3" y="113.4" text-anchor="middle" font-family="'Kaiti TC','BiauKai','DFKai-SB','Songti TC',serif" font-weight="700" font-size="10.8" letter-spacing="1.4" fill="#e0dbcb">煙蠻鎮雄</text>
    <text x="131" y="113" text-anchor="middle" font-family="'Kaiti TC','BiauKai','DFKai-SB','Songti TC',serif" font-weight="700" font-size="10.8" letter-spacing="1.4" fill="#3b372f">煙蠻鎮雄</text>
    <!-- Flat slab lying in front of it -->
    <path d="M66 140Q66 128 76 124L106 122Q114 123 112 132L109 142Z" fill="#a19d8c"/>
    <path d="M70 128Q76 124 86 123.6L106 122.4Q112 123 111 127Q100 125 86 126.4Q76 127 70 128Z" fill="#c2beae"/>
    <path d="M80 131q8-2 16-1" fill="none" stroke="#7f9c55" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>
    <!-- The Tiger stele: a tall pointed slab with the one-stroke cursive 虎 in a recessed panel and a column of small text -->
    <path d="M3 140L6 104Q11 84 26 71L32 67.6Q39 71 47 85Q57 103 62 140Z" fill="#a8a493"/>
    <path d="M3 140L6 104Q11 84 26 71L32 67.6Q26 76 22 88Q17 104 18 140Z" fill="#8d8a79"/>
    <path d="M32 67.6Q39 71 47 85Q57 103 62 140H58Q53 104 44 86Q38 75 32 67.6Z" fill="#bcb8a7"/>
    <path d="M23 83.6h17v40h-17Z" fill="#b4b09f"/>
    <path d="M23 123.6v-40h17" fill="none" stroke="#7d7a68" stroke-width=".8"/>
    <path d="M40 83.6v40h-17" fill="none" stroke="#cdc9b8" stroke-width=".7"/>
    <g transform="translate(24.2 85.4) scale(.74 .86)">
{tiger_glyph()}
    </g>
    <path d="M19.4 88v2.4m0 2v1.8m0 2v2.4m0 2v1.6m0 2v2.4m0 2.2v2m0 2.2v2.4" fill="none" stroke="#4a463c" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M44 92v1.6m0 2v1.6m1 2v1.4" fill="none" stroke="#8e8a78" stroke-width=".9" stroke-linecap="round"/>
    <path d="M8 120q4-3 9-2m26-30q3 2 4 6" fill="none" stroke="#7f9c55" stroke-width="1.4" stroke-linecap="round" opacity=".5"/>
    <!-- Silvergrass in the foreground -->
    <g transform="translate(64 148) scale(.95)"><g class="sway"><use href="#stem"/><use href="#stem" transform="translate(7 2) rotate(11) scale(.85)"/></g></g>
    <g transform="translate(-9 150) scale(1.05)"><g class="sway b"><use href="#stem"/><use href="#stem" transform="translate(8 0) rotate(12) scale(.8)"/></g></g>
    <g transform="translate(150 146) scale(1.1)"><g class="sway c"><use href="#stem"/><use href="#stem" transform="translate(8 0) rotate(13) scale(.82)"/></g></g>
    <g transform="translate(164 150) scale(.9)"><g class="sway"><use href="#stem" transform="rotate(-8)"/></g></g>
    <g transform="translate(168 134) scale(.75)"><g class="sway b"><use href="#stem" transform="rotate(-10)"/></g></g>
    <path d="M8 146q30-10 60-4t50-2t54 2v6H8Z" fill="#4f8459"/>
  </g>
</svg>
'''
    open(out, 'w', encoding='utf-8').write(svg)


if __name__ == '__main__':
    main(sys.argv[1])
