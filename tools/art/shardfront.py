# Shardfront's models (how it works: forge.py). Our own designs: frontier crews in patched white and orange with twin air
# tanks, a six-wheeled buggy, foes of living crystal. Nothing here may bring another game to mind.
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forge as f
from forge import box, loft, limb, rod, pipe, ball, ring, bolts, shard, piece
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/shardfront/art')
PI = math.pi

def rifle(x=0, y=0, z=0):          # a rivet gun grown up: a fat drum under a square body
    p = lambda a, b, c: (x + a, y + b, z + c)
    box('gun', p(.12, 0, 0), (.46, .06, .095), bevel=.012); box('white', p(.2, 0, .048), (.3, .066, .035), bevel=.01, top=(.85, .8))
    box('orange', p(.3, 0, -.018), (.1, .068, .05), bevel=.008)
    box('dark', p(-.2, 0, -.012), (.2, .045, .08), top=(1, .8), bevel=.014); box('rubber', p(-.31, 0, -.02), (.035, .05, .13), bevel=.012)
    rod('steel', p(.34, 0, .012), p(.68, 0, .012), .017, 10); rod('gun', p(.34, 0, .012), p(.52, 0, .012), .03, 10); rod('gun', p(.63, 0, .012), p(.71, 0, .012), .026, 10)
    for i in range(4): ring('steel', p(.38 + i * .035, 0, .012), .031, .005, (0, PI / 2, 0), 12, 5)
    f.loft('orange', [(-.034, 0, 0, .058, .058, 2), (.034, 0, 0, .058, .058, 2)], at=p(.16, 0, -.09), rot=(PI / 2, 0, 0), segs=14)
    f.loft('steel', [(-.038, 0, 0, .028, .028, 2), (.038, 0, 0, .028, .028, 2)], at=p(.16, 0, -.09), rot=(PI / 2, 0, 0), segs=8)
    box('rubber', p(-.05, 0, -.09), (.045, .04, .12), rot=(0, .3, 0), bevel=.012)
    box('gun', p(.08, 0, .085), (.13, .035, .035), bevel=.008); box('visor', p(.146, 0, .085), (.006, .026, .026), bevel=0); box('lamp', p(.4, .034, -.02), (.05, .012, .018), bevel=0)

def trooper():
    f.reset(); f.scale(1.0)
    piece('body')          # turns to aim; 0 is between the hips
    loft('cloth', [(-.1, 0, 0, .1, .14, 2.6), (-.02, 0, 0, .125, .175, 2.6), (.08, 0, 0, .115, .15, 2.4), (.2, .01, 0, .125, .16, 2.4), (.26, .01, 0, .12, .16, 2.4)], segs=14)
    ring('leather', (0, 0, .015), .15, .022, segs=16, sides=5, flat=1.5)
    for y, w in ((.13, .07), (-.13, .07), (.06, .05)): box('leather', (.115 if abs(y) < .1 else .06, y * 1.2, .01), (.06, w, .09), bevel=.012)
    loft('white', [(.19, .01, 0, .125, .165, 3), (.24, .015, 0, .155, .2, 3.2), (.36, .02, 0, .178, .225, 3.4), (.46, .005, 0, .165, .222, 3.4), (.52, -.01, 0, .125, .17, 3), (.545, -.01, 0, .09, .11, 2.4)], segs=18)
    box('orange', (.172, 0, .385), (.05, .2, .15), rot=(0, -.06, 0), top=(.8, .72), bevel=.012); box('dark', (.165, 0, .27), (.05, .16, .05), bevel=.01)
    for i in range(3): box('dark', (.196, 0, .345 + i * .035), (.012, .13, .012), bevel=0)
    box('lamp', (.192, .12, .42), (.02, .03, .03), bevel=.006); bolts('steel', [(.182, y, z) for y in (-.155, .155) for z in (.3, .46)], .009, .012, (0, PI / 2, 0))
    loft('rubber', [(.52, -.005, 0, .075, .08, 2), (.6, 0, 0, .07, .075, 2)], segs=12); ring('dark', (0, 0, .555), .09, .02, segs=16, sides=6)
    # the head: a round shell, a dark band to see through, a breather with two hoses to the tanks
    loft('white', [(.585, .0, 0, .085, .085, 2.2), (.62, .005, 0, .118, .112, 2.3), (.69, .005, 0, .136, .124, 2.4), (.77, -.005, 0, .134, .122, 2.3), (.835, -.012, 0, .108, .1, 2.2), (.873, -.02, 0, .06, .056, 2)], segs=18)
    loft('visor', [(.695, .012, 0, .137, .121, 2.5), (.71, .014, 0, .144, .126, 2.5), (.752, .012, 0, .143, .125, 2.5), (.765, .01, 0, .136, .12, 2.5)], segs=18)
    loft('dark', [(.6, .075, 0, .05, .055, 2.6), (.64, .088, 0, .062, .07, 2.8), (.682, .08, 0, .056, .066, 2.8)], segs=12)
    for y in (-.05, .05): rod('steel', (.13, y * .7, .638), (.166, y * .9, .632), .021, 10); pipe('rubber', [(.12, y * 1.6, .628), (.03, y * 2.9, .57), (-.12, y * 3.0, .5)], .014)
    box('orange', (-.02, 0, .868), (.2, .035, .022), bevel=.008); box('dark', (-.02, .128, .73), (.06, .02, .075), bevel=.01); box('dark', (-.02, -.128, .73), (.06, .02, .075), bevel=.01); rod('steel', (-.05, -.135, .74), (-.07, -.14, .95), .004, 5)
    # air on the back
    box('dark', (-.17, 0, .34), (.07, .26, .34), bevel=.02); box('steel', (-.24, 0, .24), (.1, .3, .025), bevel=.006); box('steel', (-.24, 0, .44), (.1, .3, .025), bevel=.006)
    for y, s in ((.078, 'orange'), (-.078, 'steel')):
        loft(s, [(.12, 0, 0, .03, .03, 2), (.145, 0, 0, .066, .066, 2), (.5, 0, 0, .066, .066, 2), (.535, 0, 0, .04, .04, 2), (.56, 0, 0, .02, .02, 2)], at=(-.25, y, 0), segs=14); ring('gun', (-.25, y, .555), .022, .007, segs=10, sides=5)
    box('signal', (-.315, 0, .34), (.008, .02, .05), bevel=0)
    # arms, holding the gun at the shoulder
    for side, el, ha in ((-1, (.06, -.33, .25), (.23, -.13, .34)), (1, (.2, .24, .25), (.47, -.05, .39))):
        sh = (0, side * .235, .455)
        limb('cloth', sh, el, .066, .052, .06); limb('white', el, ha, .058, .042, .055, p=3); ball('dark', el, (.052, .052, .052), 10, 7)
        limb('cloth', ha, tuple(ha[i] + (ha[i] - el[i]) * .22 for i in range(3)), .036, .034); box('cloth', (ha[0] + .045, ha[1], ha[2] + .01), (.085, .06, .075), bevel=.02)
        loft('white', [(-.075, 0, 0, .088, .06, 2.8), (-.02, 0, 0, .104, .076, 2.8), (.05, 0, 0, .088, .064, 2.6), (.085, 0, 0, .045, .035, 2.2)], at=(0, side * .272, .46), rot=(side * -.32, 0, 0), segs=12)
        if side < 0: box('orange', (0, side * .345, .455), (.11, .02, .07), rot=(side * -.32, 0, 0), bevel=.008)
        else: loft('orange', [(-.079, 0, 0, .092, .064, 2.8), (-.055, 0, 0, .1, .071, 2.8)], at=(0, side * .272, .46), rot=(side * -.32, 0, 0), segs=12)
    rifle(.26, -.115, .435)
    piece('thigh')         # 0 is the hip
    limb('cloth', (0, 0, .03), (0, 0, -.42), .098, .066, .088); loft('white', [(-.33, .022, 0, .07, .072, 3), (-.27, .026, 0, .084, .084, 3), (-.13, .022, 0, .096, .092, 3), (-.09, .015, 0, .085, .08, 3)], segs=12)
    box('leather', (0, .09, -.16), (.1, .035, .12), bevel=.012); box('orange', (.105, 0, -.2), (.02, .07, .07), bevel=.008)
    piece('shin')          # 0 is the knee; the sole is .5 below
    ball('dark', (0, 0, 0), (.066, .066, .066), 10, 7); loft('white', [(-.05, 0, 0, .035, .05, 3), (0, .012, 0, .048, .062, 3), (.05, 0, 0, .035, .045, 3)], at=(.055, 0, -.005), segs=10)
    limb('cloth', (0, 0, -.02), (-.01, 0, -.42), .062, .05, .064); loft('white', [(-.37, .004, 0, .062, .06, 3), (-.3, .006, 0, .07, .068, 3), (-.15, .004, 0, .08, .076, 3), (-.075, .006, 0, .072, .068, 3)], segs=12)
    loft('orange', [(-.37, .004, 0, .065, .063, 3), (-.335, .005, 0, .069, .067, 3)], segs=12)
    loft('dark', [(-.5, .045, 0, .14, .058, 3.4), (-.47, .045, 0, .145, .062, 3.4), (-.43, .03, 0, .115, .056, 3), (-.385, .0, 0, .07, .056, 2.6), (-.33, -.005, 0, .062, .056, 2.4)], segs=14); box('rubber', (.04, 0, -.492), (.3, .13, .03), bevel=.01); box('steel', (.15, 0, -.45), (.05, .1, .03), rot=(0, .35, 0), bevel=.01)
    f.finish('trooper', OUT, 1024)

def buggy():
    f.reset(); f.scale(2.2)
    piece('body')          # 0 is the ground under its middle; wheels at x 1.5, 0, -1.5 and y .95
    X = lambda rings, **k: loft(k.pop('s'), rings, axis='x', **k)
    # (rings along x: where, middle across, middle up, half across, half up, squareness)
    X([(-2.25, 0, .98, .5, .16, 5), (-2.1, 0, .98, .62, .24, 5), (-.9, 0, .98, .68, .27, 6), (.7, 0, .98, .68, .27, 6), (1.7, 0, .95, .62, .22, 5), (2.3, 0, .9, .5, .13, 5)], s='dark', segs=20)
    X([(.62, 0, 1.2, .7, .1, 5), (.8, 0, 1.24, .73, .16, 5), (1.5, 0, 1.17, .7, .15, 5), (2.15, 0, 1.03, .6, .13, 5), (2.42, 0, .95, .5, .08, 4)], s='orange', segs=20)
    box('white', (1.45, 0, 1.335), (1.1, .42, .03), rot=(0, .13, 0), bevel=.02); box('dark', (1.3, 0, 1.36), (.42, .3, .03), rot=(0, .13, 0), bevel=.01)
    for i in range(5): box('gun', (1.15 + i * .075, 0, 1.392 - i * .01), (.03, .26, .02), rot=(0, .5, 0), bevel=0)
    for y in (-1, 1):
        # sides, steps and the guards over the wheels
        box('white', (-.1, y * .72, 1.12), (1.5, .1, .34), bevel=.03, top=(.94, .6)); box('orange', (-.1, y * .775, 1.12), (.9, .02, .1), bevel=.01); box('steel', (.0, y * .82, .66), (2.4, .16, .05), bevel=.015)
        for x in (-.8, .8): box('dark', (x, y * .7, .74), (.08, .3, .08), bevel=.01)
        for x in (1.5, 0, -1.5):
            loft('white', [(-.26, 0, 0, .7, .7, 2), (-.24, 0, 0, .74, .74, 2), (.24, 0, 0, .74, .74, 2), (.26, 0, 0, .7, .7, 2)], at=(x, y * .97, .6), rot=(PI / 2, 0, 0), segs=9, arc=(PI * .16, PI * .84))
            rod('steel', (x, y * .35, .72), (x, y * .8, .56), .05); rod('steel', (x - .16, y * .45, 1.0), (x - .03, y * .78, .6), .035); ring('orange', (x - .1, y * .6, .82), .055, .016, (y * .95, 0, 0), 10, 5)
            rod('gun', (x, y * .6, .56), (x, y * .92, .56), .09, 10)
        box('lamp', (2.34, y * .36, 1.05), (.06, .2, .1), bevel=.015); box('dark', (2.31, y * .36, 1.05), (.07, .26, .16), bevel=.02); box('signal', (-2.26, y * .42, 1.05), (.03, .16, .07), bevel=.01)
        # the cage
        pipe('orange', [(.72, y * .6, 1.3), (.42, y * .56, 2.02), (-.5, y * .56, 2.08), (-.62, y * .62, 1.2)], .042, 9); pipe('steel', [(-.5, y * .56, 2.05), (-1.35, y * .5, 1.24)], .032, 8)
        # seats, and a driver on the right one
        box('leather', (-.05, y * .3, 1.3), (.5, .42, .12), bevel=.04); box('leather', (-.32, y * .3, 1.6), (.12, .42, .6), rot=(0, -.2, 0), bevel=.05); box('leather', (-.42, y * .3, 1.97), (.1, .24, .14), rot=(0, -.2, 0), bevel=.03)
        box('dark', (-1.45, y * .74, 1.08), (1.1, .14, .3), bevel=.02); box('orange' if y > 0 else 'steel', (-1.2, y * .84, 1.12), (.34, .14, .36), bevel=.03); box('dark', (-1.2, y * .92, 1.12), (.06, .02, .4), bevel=0)
        rod('gun', (-1.7, y * .66, .8), (-2.4, y * .66, .86), .06, 10); rod('steel', (-2.3, y * .66, .85), (-2.46, y * .66, .865), .075, 10)
    for x in (.42, -.5): rod('orange', (x, -.56, 2.02 if x > 0 else 2.08), (x, .56, 2.02 if x > 0 else 2.08), .042, 9)
    box('steel', (-.05, 0, 2.09), (.8, 1.0, .03), rot=(0, .06, 0), bevel=.01); box('dark', (.45, 0, 2.12), (.08, .7, .08), bevel=.02)
    for y in (-.24, -.08, .08, .24): box('lamp', (.495, y, 2.12), (.02, .1, .05), bevel=0)
    box('visor', (.63, 0, 1.52), (.03, 1.08, .42), rot=(0, -.42, 0), bevel=.01); box('dark', (.56, 0, 1.33), (.2, 1.2, .14), bevel=.03); box('signal', (.45, -.3, 1.4), (.02, .14, .05), bevel=0); ring('rubber', (.34, -.3, 1.47), .13, .018, (0, 1.05, 0), 16, 6)
    # the driver
    loft('cloth', [(1.36, -.14, 0, .15, .17, 3), (1.5, -.17, 0, .13, .16, 3)], at=(0, -.3, 0)); loft('white', [(1.48, -.18, 0, .15, .19, 3), (1.68, -.2, 0, .17, .22, 3.2), (1.8, -.2, 0, .12, .15, 3)], at=(0, -.3, 0), segs=12)
    ball('white', (-.17, -.3, 1.93), (.135, .125, .14), 14, 10); loft('visor', [(1.9, 0, 0, .14, .128, 2.5), (1.96, 0, 0, .14, .128, 2.5)], at=(-.158, -.3, 0), segs=14)
    for y in (-.52, -.1): limb('cloth', (-.17, y, 1.72), (.1, y * .9 - .02, 1.55), .055, .045); limb('white', (.1, y * .9 - .02, 1.55), (.32, y * .5 - .14, 1.54), .045, .035)
    # behind: tanks, a crate, a spare, the mast the gun sits on
    for y, s in ((.3, 'orange'), (-.3, 'steel')):
        loft(s, [(-2.2, 0, 0, .06, .06, 2), (-2.12, 0, 0, .19, .19, 2), (-1.35, 0, 0, .19, .19, 2), (-1.27, 0, 0, .06, .06, 2)], axis='x', at=(0, y, 1.46), segs=16)
        for x in (-1.95, -1.5): ring('gun', (x, y, 1.46), .195, .016, (0, PI / 2, 0), 18, 5)
    box('steel', (-1.75, 0, 1.24), (1.0, 1.2, .05), bevel=.01); loft('dark', [(1.2, 0, 0, .2, .2, 2), (2.1, 0, 0, .13, .13, 2), (2.28, 0, 0, .2, .2, 2), (2.36, 0, 0, .2, .2, 2)], at=(-.75, 0, 0), segs=14)
    pipe('rubber', [(-1.3, .3, 1.5), (-1.05, .16, 1.75), (-.86, .05, 2.05)], .03); rod('gun', (-2.0, -.55, 1.25), (-2.05, -.56, 2.9), .008, 5); box('orange', (-2.055, -.5, 2.76), (.012, .14, .1), bevel=0)
    limb('gun', (2.42, -.62, .82), (2.42, .62, .82), .07, .07, .07, 8); box('steel', (2.44, 0, .82), (.12, .3, .16), bevel=.03); ring('orange', (2.53, .0, .74), .05, .014, (PI / 2, 0, 0), 10, 6)
    bolts('steel', [(x, y, 1.355 - (x - 1) * .13 + .02) for x in (1.0, 1.9) for y in (-.17, .17)], .022, .02)
    piece('wheel')         # turns round y
    prof = [(-.2, .4), (-.21, .5), (-.15, .56), (.15, .56), (.21, .5), (.2, .4)]
    loft('rubber', [(t, 0, 0, r, r, 2) for t, r in prof], rot=(PI / 2, 0, 0), segs=22)
    for i in range(22):
        a = i / 22 * math.tau
        for y, k in ((-.1, .1), (.1, -.1)): box('rubber', (math.cos(a + k * .7) * .565, y, math.sin(a + k * .7) * .565), (.05, .19, .075), rot=(0, -a - k * .7, k * 2.2), bevel=.008)
    for y in (-1, 1):
        loft('white', [(.0, 0, 0, .36, .36, 2), (.03, 0, 0, .33, .33, 2), (.02, 0, 0, .25, .25, 2)], at=(0, y * .19, 0), rot=(-y * PI / 2, 0, 0), segs=18); loft('orange', [(0, 0, 0, .15, .15, 2), (.06, 0, 0, .12, .12, 2)], at=(0, y * .2, 0), rot=(-y * PI / 2, 0, 0), segs=6)
        bolts('steel', [(math.cos(a) * .27, y * .22, math.sin(a) * .27) for a in [i / 6 * math.tau for i in range(6)]], .028, .04, (PI / 2, 0, 0))
    piece('gun')           # 0 is where it turns, on the mast
    box('dark', (0, 0, .12), (.46, .3, .26), bevel=.03, top=(.8, .8)); box('orange', (-.1, 0, .27), (.26, .2, .06), bevel=.02); box('white', (.18, .19, .12), (.5, .05, .34), rot=(0, 0, .16), bevel=.02); box('white', (.18, -.19, .12), (.5, .05, .34), rot=(0, 0, -.16), bevel=.02)
    for y in (-.075, .075):
        rod('steel', (.2, y, .13), (1.55, y, .13), .03, 10); rod('gun', (.2, y, .13), (.8, y, .13), .052, 10); rod('gun', (1.38, y, .13), (1.58, y, .13), .048, 10)
        for i in range(5): ring('steel', (.45 + i * .07, y, .13), .054, .008, (0, PI / 2, 0), 12, 5)
    loft('orange', [(-.13, 0, 0, .16, .16, 2), (.13, 0, 0, .16, .16, 2)], at=(-.12, -.28, .08), rot=(PI / 2, 0, 0), segs=16); box('visor', (.1, .1, .36), (.16, .08, .08), bevel=.01); box('lamp', (.2, -.12, .3), (.03, .08, .08), bevel=0)
    f.finish('buggy', OUT, 1024)

# ---- the foes: splinters of sea-green glass that hold together round a warm core (the core itself is drawn by the game)
def skitter():
    f.reset(); f.scale(1.0); f.rnd.seed(11)
    piece('body')          # 0 is its middle
    for i in range(9):     # a back of plates, longest at the tail
        a = -.9 + i / 8 * 1.8
        shard(('glass', 'glassdeep', 'glass')[i % 3], (.3 - abs(a) * .1, a * .32, .02), (-.75 - .25 * math.cos(a * 1.6), a * .52, .34 + .22 * math.cos(a * 2)), .16, 5, .4, .7)
    for i in range(6): a = i / 6 * math.tau; shard('glassdeep', (.05, 0, -.02), (.12 + math.cos(a) * .34, math.sin(a) * .36, -.2), .13, 5, .4, .8)
    for y in (-1, 1): shard('glass', (.2, y * .16, .05), (.95, y * .26, -.02), .13, 5, .35, .7); shard('glasspale', (.55, y * .2, .02), (1.15, y * .07, -.22), .065, 5, .3, .9); shard('glasspale', (-.1, y * .1, .25), (-.5, y * .22, .72), .06, 5, .3, .8)
    shard('glasspale', (-.05, 0, .3), (-.62, 0, .92), .08, 6, .3, .8)
    piece('thigh'); shard('glassdeep', (0, 0, 0), (0, .5, .36), .085, 5, .4, .8); shard('glass', (0, .1, .1), (.02, .56, .47), .05, 5, .4, .8)       # out along y
    piece('claw'); shard('glass', (0, 0, .05), (0, .26, -.86), .075, 5, .22, .7); shard('glasspale', (0, .06, -.2), (0, .3, -.94), .035, 5, .3, .8)
    f.finish('skitter', OUT, 512, angle=1, low=0)

def lancer():
    f.reset(); f.scale(1.6); f.rnd.seed(5)
    piece('body')          # 0 is the core; it floats 2.3 above the ground
    for i in range(7):
        a = PI * .42 + i / 6 * PI * 1.16
        c, s = math.cos(a), math.sin(a)
        shard('glass' if i % 2 else 'glassdeep', (c * .16 - .05, s * .3, -.15), (c * .32 - .22, s * .34, 1.25 + .45 * math.cos((i - 3) * .7)), .19, 5, .4, .75); shard('glassdeep' if i % 2 else 'glass', (c * .16 - .05, s * .3, .2), (c * .1 - .1, s * .1, -1.35 - .4 * math.cos((i - 3) * .8)), .17, 5, .3, .8)
    shard('glasspale', (-.3, 0, .4), (-.62, 0, 1.95), .12, 6, .35, .8)
    piece('lance'); shard('glassdeep', (-.55, 0, 0), (.9, 0, 0), .13, 6, .3, .5); shard('glasspale', (.1, 0, 0), (1.45, 0, 0), .07, 6, .2, .8)
    piece('splinter'); shard('glasspale', (0, 0, -.25), (0, 0, .3), .08, 5, .5, .4)
    f.finish('lancer', OUT, 512, angle=1, low=0)

def nest():
    f.reset(); f.scale(5); f.rnd.seed(21); R = f.rnd.uniform
    piece('body')          # 0 is the ground; the core hangs at 3
    loft('stone', [(-.6, 0, 0, 3.7, 3.7, 2), (.05, 0, 0, 3.3, 3.3, 2), (.35, .1, 0, 2.4, 2.4, 2), (.5, 0, 0, 1.2, 1.2, 2)], segs=16)
    for i in range(11):
        a = i / 11 * math.tau + R(-.12, .12); h = 3.6 + R(0, 2.6)
        shard('glass' if i % 3 else 'glasspale', (math.cos(a) * 1.9, math.sin(a) * 1.9, -.2), (math.cos(a) * (2.0 + R(-.3, .7)), math.sin(a) * (2.0 + R(-.3, .7)), h), R(.42, .62), 6, .35, .8)
    for i in range(16): a = i / 16 * math.tau + R(-.15, .15); shard('glassdeep', (math.cos(a) * 2.3, math.sin(a) * 2.3, -.2), (math.cos(a) * R(3.3, 4.1), math.sin(a) * R(3.3, 4.1), R(.9, 2.2)), R(.24, .4), 5, .35, .8)
    for i in range(14): a = R(0, 6.28); d = R(2.6, 3.7); shard('glasspale', (math.cos(a) * d, math.sin(a) * d, -.1), (math.cos(a) * (d + .2), math.sin(a) * (d + .2), R(.4, 1.0)), .12, 5, .4, .8)
    f.finish('nest', OUT, 1024, angle=1, low=0)

# the gun in your own hands, seen from behind it: 0 is the grip, it points along +x
def gunview():
    f.reset(); f.scale(.6)
    piece('body'); rifle(.05, 0, .09)
    for (hx, hy, hz), (ex, ey, ez), s in (((0, -.01, 0), (-.42, -.16, -.2), 1), ((.36, .01, .045), (-.12, .3, -.2), -1)):
        limb('cloth', (hx - (hx - ex) * .1, hy - (hy - ey) * .1, hz - (hz - ez) * .1), (ex, ey, ez), .034, .052, .044, 12); limb('white', (hx - (hx - ex) * .3, hy - (hy - ey) * .3, hz - (hz - ez) * .3), (ex, ey, ez), .046, .062, .058, 14, p=3)
        ring('orange', (hx - (hx - ex) * .34, hy - (hy - ey) * .34, hz - (hz - ez) * .34), .05, .008, along_rot((hx, hy, hz), (ex, ey, ez)), 16, 5)
        box('cloth', (hx - .015, hy, hz), (.085, .07, .075), bevel=.022)
        for i in range(4): limb('leather', (hx + .035 - i * .022, hy + s * .03, hz + .012), (hx + .035 - i * .022, hy - s * .032, hz + .022), .013, .011, .013, 7)
    f.finish('gunview', OUT, 1024, samples=8, low=0)
def along_rot(a, b): return tuple(f.along(a, b)[0].to_euler())

# red sandstone, worn into shelves: 1 metre round, the game makes them as wide as its rocks are
def rocks():
    import bmesh
    from mathutils import noise, Vector
    f.reset(); f.scale(1.0)
    for k in range(3):
        piece(f'rock{k}'); bm = bmesh.new(); rows = []; hgt = (1.75, 1.5, 1.95)[k]
        for j in range(27):
            t = j / 26; row = []
            shelf = .055 * math.copysign(abs(math.sin(t * 17 + k)) ** .5, math.sin(t * 17 + k)) + .03 * math.sin(t * 41 + k * 2)
            for i in range(40):
                a = i / 40 * math.tau; d = Vector((math.cos(a), math.sin(a), 0))
                r = .97 - t * .17 + shelf + .16 * noise.noise(d * 1.5 + Vector((k * 7, 0, t * .7))) + .07 * noise.noise(d * 5 + Vector((0, k * 5, t * 5))) - .16 * max(0, noise.noise(d * 2.6 + Vector((3, k * 3, t * .3)))) 
                if t > .9: r *= 1 - ((t - .9) / .1) ** 2 * .3
                row.append(bm.verts.new((d.x * r, d.y * r, -.25 + t * (hgt + .25) + .05 * noise.noise(d * 2 + Vector((0, 0, k + 9))) * (t > .5))))
            if rows:
                for i in range(40): bm.faces.new((rows[-1][i], rows[-1][(i + 1) % 40], row[(i + 1) % 40], row[i]))
            rows.append(row)
        top = bm.verts.new((0, 0, hgt + .03))
        for i in range(40): bm.faces.new((rows[-1][i], rows[-1][(i + 1) % 40], top))
        f.add(bm, 'sandstone')
        for i in range(5): a = i * 2.4 + k; ball('sandstone', (math.cos(a) * 1.02, math.sin(a) * 1.02, -.03), (.17 + .05 * math.sin(i * 3), .14, .12), 9, 6, (i, i * 2, i * 3))
    f.finish('rocks', OUT, 1024, glow=False, angle=50, low=.3)

def base():
    f.reset(); f.scale(5)
    piece('body')          # 0 is the middle of the landing pad; x and y as in view.js's old one
    loft('steel', [(-.6, 0, 0, 5.7, 5.7, 2), (.1, 0, 0, 5.5, 5.5, 2), (.2, 0, 0, 5.3, 5.3, 2)], segs=32); loft('orange', [(.19, 0, 0, 5.05, 5.05, 2), (.235, 0, 0, 5.0, 5.0, 2)], segs=32); loft('dark', [(.2, 0, 0, 4.5, 4.5, 2), (.27, 0, 0, 4.45, 4.45, 2)], segs=32)
    for a in (.4, .4 + PI / 2): box('white', (0, 0, .28), (3.6, .55, .03), rot=(0, 0, a), bevel=.01)
    for i in range(12):
        a = i / 12 * math.tau; box('gun', (math.cos(a) * 5.35, math.sin(a) * 5.35, .22), (.5, .3, .16), rot=(0, 0, a), bevel=.04); box('signal' if i % 2 else 'lamp', (math.cos(a) * 5.38, math.sin(a) * 5.38, .32), (.2, .14, .06), rot=(0, 0, a), bevel=.02)
    def crate(x, y, z, w, d, h, a, s):
        c, n = math.cos(a), math.sin(a); at = lambda u, v, q: (x + u * c - v * n, y + u * n + v * c, z + q)
        box(s, at(0, 0, h / 2), (w, d, h), rot=(0, 0, a), bevel=.05)
        for u in (-1, 1):
            for v in (-1, 1): box('dark', at(u * w * .47, v * d * .47, h / 2), (.16, .16, h + .06), rot=(0, 0, a), bevel=.03)
            box('dark', at(0, u * d * .47, h * .96), (w, .14, .12), rot=(0, 0, a), bevel=.02); box('steel', at(u * w * .505, 0, h * .55), (.03, d * .4, h * .3), rot=(0, 0, a), bevel=.01)
    crate(-6.4, 2, -.2, 2.1, 3.4, 2.4, -.3, 'white'); crate(-4.6, -4.6, -.1, 1.5, 1.5, 1.4, -.7, 'orange'); crate(-6.2, -3.6, -.1, 1.3, 1.7, 1.2, -.2, 'white'); crate(-6.15, -3.7, 1.12, .9, 1.0, .8, .35, 'orange')
    # the mast on the hut: lattice, dish, flag, lamp
    for x, y in ((-.22, -.22), (.22, -.22), (0, .26)): rod('steel', (-6.4 + x, 2 + y, 2.2), (-6.4 + x * .4, 2 + y * .4, 6.6), .045, 6)
    for i in range(7): z = 2.5 + i * .58; w = .24 - i * .02; rod('steel', (-6.4 - w, 2 - w, z), (-6.4 + w, 2 - w, z + .5), .025, 5); rod('steel', (-6.4 + w, 2 - w, z), (-6.4, 2 + w, z + .5), .025, 5)
    rod('gun', (-6.4, 2, 6.4), (-6.4, 2, 8.1), .03, 6); ball('signal', (-6.4, 2, 8.12), (.09, .09, .09), 8, 6); loft('white', [(0, 0, 0, .08, .08, 2), (.1, 0, 0, .45, .45, 2), (.22, 0, 0, .7, .7, 2), (.2, 0, 0, .64, .64, 2)], at=(-6.15, 1.9, 5.4), rot=(.3, 1.1, 0), segs=16)
    box('orange', (-5.86, 2, 6.9), (.95, .02, .55), bevel=0); box('dark', (-5.33, 2.35, .85), (.06, .9, 1.7), rot=(0, 0, -.3), bevel=.02); box('lamp', (-5.32, 2.3, 1.95), (.08, .5, .08), rot=(0, 0, -.3), bevel=0)
    for i, (x, y) in enumerate(((-5.2, 5.1), (-4.5, 5.6), (-5.4, 5.9))): loft('orange' if i else 'steel', [(-.1, 0, 0, .34, .34, 2), (.95, 0, 0, .34, .34, 2)], at=(x, y, 0), segs=16); [ring('gun', (x, y, z), .345, .025, segs=18, sides=5) for z in (.2, .5, .8)]
    f.finish('base', OUT, 1024, low=0)

# pictures that repeat (sand, stone) and the sky all round, made of noise
def tile(n, seed, slope, lo=1, stretch=(1, 1)):
    import numpy as np
    r = np.random.default_rng(seed); x = np.fft.fftfreq(n) * n; k = np.hypot(x[:, None] * stretch[1], x[None] * stretch[0]); k[0, 0] = 1
    q = np.fft.ifft2(np.exp(2j * PI * r.random((n, n))) * k ** -slope * (k >= lo)).real
    return (q - q.mean()) / q.std()
def save(name, a, q=88):
    from PIL import Image
    import numpy as np
    Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).save(os.path.join(OUT, name + '.webp'), quality=q, method=6)
def bumps(h, k):
    import numpy as np
    x, y = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; z = 1 / np.sqrt(x * x + y * y + 1)
    return np.stack([x * z, y * z, z], -1) * .5 + .5
def ground():
    import numpy as np
    os.makedirs(OUT, exist_ok=True); n = 1024; mix = lambda a, b, t: np.array(a) * (1 - t[..., None]) + np.array(b) * t[..., None]; s = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1)
    big, mid, fine = tile(n, 1, 1.7, 2), tile(n, 2, 1.1, 8), tile(n, 3, .35, 60)
    yy, xx = np.mgrid[0:n, 0:n] / n; rip = np.sin((yy * 22 + .18 * big + .05 * mid) * 2 * PI); rip = np.sign(rip) * np.abs(rip) ** .7
    # pebbles: nearest of scattered points, wrapped round
    r = np.random.default_rng(4); peb = np.zeros((n, n))
    for _ in range(520):
        cx, cy = r.integers(0, n, 2); R = int(3 + r.random() ** 4 * 17); g = np.arange(-R, R + 1); d = (g[None] / R) ** 2 + (g[:, None] / R / (.6 + r.random() * .4)) ** 2; ix = np.ix_((cy + g) % n, (cx + g) % n); peb[ix] = np.maximum(peb[ix], np.sqrt(np.clip(1 - d, 0, 1)) * R / 9)
    on = s(peb, .02, .2); h = .5 * big + .28 * mid + .1 * fine + .28 * rip * s(big, -1, 1) + peb * 2.2
    c = mix((.70, .50, .34), (.82, .64, .45), s(big * .5 + rip * .35 + mid * .3, -1.4, 1.4)); c = c * (1 + .055 * fine[..., None]); c = c * (1 - on[..., None]) + mix((.46, .33, .26), (.70, .56, .45), s(mid, -1.5, 1.5)) * on[..., None]
    c *= (1 - .28 * s(np.roll(peb, (-4, -4), (0, 1)) - peb, .02, .6))[..., None]
    save('sand-color', c); save('sand-normal', bumps(h, .55), 90)
    lay = tile(n, 7, 1.5, 2, (5, 1)); big, mid, fine = tile(n, 8, 1.8, 2), tile(n, 9, 1.0, 6), tile(n, 10, .4, 50); crack = 1 - s(np.abs(tile(n, 11, 1.5, 4)), 0, .07)
    h = lay * 1.1 + big * .5 + mid * .4 + fine * .1 - crack * 1.3; c = mix((.42, .24, .17), (.74, .48, .33), s(lay * .5 + big * .35 + mid * .25, -1.5, 1.5)) * (1 + .06 * fine[..., None]) * (1 - .45 * crack[..., None])
    save('stone-color', c); save('stone-normal', bumps(h, .75), 90)
def sky():
    import numpy as np
    w, hh = 2048, 1024; v = (.5 - (np.arange(hh) + .5) / hh)[:, None] * PI; u = ((np.arange(w) + .5) / w * 2 * PI - PI)[None]; up = np.sin(v) * np.ones((1, w)); s = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1); T = lambda t: t[..., None]
    low, top, hot, floor = (np.array(c) for c in ((.93, .78, .62), (.25, .47, .66), (1, .93, .78), (.55, .38, .27)))
    k = s(up, 0, .75) ** .55; c = low * (1 - T(k)) + top * T(k)
    sun = np.array([-45, 80, 38]) / np.linalg.norm([-45, 80, 38]); d = np.stack([np.cos(v) * np.cos(u), up, np.cos(v) * np.sin(u)], -1) @ sun
    c += T(s(d, .3, 1) ** 3 * .22) * hot + T(s(d, .985, 1) ** 2 * .5) * hot
    # high thin cloud, laid on a flat ceiling so it draws together at the horizon
    n = 1024; a, b = tile(n, 21, 1.55, 2, (1, 2.4)), tile(n, 22, 1.2, 5); den = np.maximum(up, .06); X = (np.cos(v) * np.cos(u) / den * 150).astype(int) % n; Z = (np.cos(v) * np.sin(u) / den * 150).astype(int) % n
    cl = s(a[Z, X] + .35 * b[Z, X], .1, 2.4) * s(up, .05, .3); c = c * (1 - T(cl) * .75) + np.array((1, .95, .88)) * T(cl) * .75
    # far mesas, two rows, fading into the haze
    r = np.random.default_rng(5)
    for amp, haze, seed in ((.085, .72, 1), (.055, .45, 2)):
        line = np.zeros(w); r = np.random.default_rng(seed)
        for _ in range(15): x, half, top_ = r.integers(0, w), r.integers(30, 150), r.random() ** .6 * amp; dist = np.abs((np.arange(w) - x + w // 2) % w - w // 2); line = np.maximum(line, top_ * np.clip((half - dist) / 14 + 1, 0, 1) ** .6)
        line += .006 + .004 * np.interp(np.arange(w), np.linspace(0, w, 200), r.random(200)); on = s(line[None] - up, 0, .003) * (up > -.05); shade = .85 + .15 * np.sin(up * 420 + 2 * np.sin(u * 9))
        c = c * (1 - T(on)) + T(on) * (low * haze + np.array((.5, .27, .2)) * (1 - haze) * T(shade))
    c = c * (1 - T(s(-up, 0, .04))) + floor * T(s(-up, 0, .04)); save('sky', c, 90)

if __name__ == '__main__':
    todo = {k: v for k, v in globals().items() if k in ('trooper', 'buggy', 'skitter', 'lancer', 'nest', 'gunview', 'rocks', 'base', 'ground', 'sky')}
    for name in sys.argv[1:] or todo: todo[name]()
