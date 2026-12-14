"""Casing gelang Smart Fall Detection - parametrik ergonomis & ramping (satuan mm).
Dua bagian: base (alas + dinding chamfered + bezel sensor tengah + lug tali pendek)
dan lid (tutup beveled + dudukan antena GPS GY-NEO6M V2).
Jalankan: python gelang_case.py
Ubah parameter di bagian PARAMETER sesuai ukuran komponen yang sebenarnya Anda beli."""
import numpy as np, trimesh
from shapely.geometry import box

# ---------------- PARAMETER ----------------
L, W      = 68.0, 38.0     # ukuran luar ramping (pas di pergelangan, ruang dalam 64.4 x 34.4 mm)
H_BASE    = 17.5           # tinggi base dirampingkan (ruang dalam 15.9 mm + ceruk tutup 1.2 mm)
FLOOR     = 1.6            # tebal alas
WALL      = 1.8            # tebal dinding samping
LID_T     = 2.4            # tebal tutup (ceruk antena 1.2 mm + atap 1.2 mm transparan RF)
R         = 5.0            # radius sudut luar lebih membulat agar nyaman
BOT_CHAMFER_XY = 2.5       # pengecilan profil bawah (chamfer nyaman di kulit)
BOT_CHAMFER_Z  = 2.8       # tinggi chamfer bawah
TOP_CHAMFER_XY = 1.0       # chamfer tepi atas tutup agar tidak menyangkut lengan baju
TOP_CHAMFER_Z  = 1.0

STRAP_W   = 20.0           # lebar tali (jarak antar lug, bagian dalam)
LUG_T, LUG_L, LUG_H = 2.8, 5.0, 5.5   # lug pendek & rendah (lug-to-lug total ~77 mm)
PIN_D     = 2.6            # lubang pin/kabel ties untuk tali

# Jendela MAX30102 tepat di TENGAH alas (x = 0, y = 0) + pad kontak lembut 0.6 mm
SENSOR_WIN = (10.0, 8.0, 0.0)     # lebar x, lebar y, posisi x = 0 (tengah)
SENSOR_PAD = (14.0, 12.0, 0.6, 2.5)  # lebar x, lebar y, tinggi tonjolan, radius sudut
USB_CUT    = (12.0, 7.0, 10.0)    # lebar y, tinggi z, tengah z (di dinding +x untuk TP4056 USB-C)

# Tata letak tutup (lid)
BTN_D, BTN_X = 7.0, 22.0          # lubang tombol batal di sisi +x
LED_D, LED_X, LED_Y = 3.0, 11.0, 12.0
BUZ_X, BUZ_Y = 11.0, 0.0          # 4 lubang suara buzzer di sisi +x tengah
POST_D, POST_PILOT, LID_HOLE = 4.6, 1.8, 2.4   # untuk sekrup M2

# Dudukan antena keramik GPS GY-NEO6M NEO-6 V2 (25x25x8.5 mm) di sisi -x tutup
GPS_ANT_SIZE   = 26.0             # ukuran ceruk antena (25 mm + toleransi 1 mm)
GPS_ANT_X      = -10.0            # pusat posisi X antena pada tutup
GPS_ANT_Y      = 0.0              # pusat posisi Y antena pada tutup
GPS_ANT_RECESS = 1.2              # kedalaman ceruk dari sisi bawah tutup (sisa atap 1.2 mm transparan RF)
GPS_ANT_RIM_H  = 3.0              # tinggi bibir penahan antena ke arah dalam casing
GPS_ANT_RIM_T  = 1.5              # tebal dinding bibir penahan antena
GPS_LED_D, GPS_LED_X, GPS_LED_Y = 2.5, 11.0, -12.0  # lubang intip LED fix GPS GY-NEO6M V2
# --------------------------------------------

def rrect_pts(l, w, r):
    r_eff = min(r, l/2 - 0.1, w/2 - 0.1)
    p = box(-l/2 + r_eff, -w/2 + r_eff, l/2 - r_eff, w/2 - r_eff).buffer(r_eff, resolution=24)
    return np.array(p.exterior.coords)[:-1]

def rrect(l, w, h, r):
    r_eff = min(r, l/2 - 0.1, w/2 - 0.1)
    p = box(-l/2 + r_eff, -w/2 + r_eff, l/2 - r_eff, w/2 - r_eff).buffer(r_eff, resolution=24)
    return trimesh.creation.extrude_polygon(p, h)

def loft_rrect(l1, w1, r1, z1, l2, w2, r2, z2):
    p1 = rrect_pts(l1, w1, r1)
    p2 = rrect_pts(l2, w2, r2)
    pts = np.vstack([
        np.column_stack([p1, np.full(len(p1), z1)]),
        np.column_stack([p2, np.full(len(p2), z2)]),
    ])
    return trimesh.convex.convex_hull(pts)

def cyl(d, h, pos, axis='z'):
    c = trimesh.creation.cylinder(radius=d/2, height=h, sections=48)
    if axis == 'y': c.apply_transform(trimesh.transformations.rotation_matrix(np.pi/2, [1, 0, 0]))
    c.apply_translation(pos); return c

def bx(sx, sy, sz, cx, cy, cz):
    b = trimesh.creation.box(extents=[sx, sy, sz]); b.apply_translation([cx, cy, cz]); return b

def union(ms):  return trimesh.boolean.union(ms, engine='manifold')
def diff(a, bs): return trimesh.boolean.difference([a] + bs, engine='manifold')

# ---- BASE (profil bawah di-chamfer agar nyaman di pergelangan) ----
bot_chamfer = loft_rrect(L - 2*BOT_CHAMFER_XY, W - 2*BOT_CHAMFER_XY, max(1.5, R - BOT_CHAMFER_XY), 0.0,
                         L, W, R, BOT_CHAMFER_Z)
upper_shell = rrect(L, W, H_BASE - BOT_CHAMFER_Z + 0.2, R)
upper_shell.apply_translation([0, 0, BOT_CHAMFER_Z - 0.2])
shell = union([bot_chamfer, upper_shell])

# Rongga dalam (bagian bawah ikut dirampingkan tipis agar tebal alas & dinding seragam)
cavity_bot = loft_rrect(L - 2*WALL - 2*BOT_CHAMFER_XY, W - 2*WALL - 2*BOT_CHAMFER_XY, max(1.0, R - WALL - BOT_CHAMFER_XY), FLOOR,
                        L - 2*WALL, W - 2*WALL, max(1.2, R - WALL), FLOOR + BOT_CHAMFER_Z)
cavity_top = rrect(L - 2*WALL, W - 2*WALL, H_BASE - FLOOR, max(1.2, R - WALL))
cavity_top.apply_translation([0, 0, FLOOR + BOT_CHAMFER_Z - 0.2])
cavity = union([cavity_bot, cavity_top])
base = diff(shell, [cavity])

# Tiang sekrup M2 tertanam aman ke dinding agar tidak membentuk tepi singgung tipis
px = L/2 - WALL - POST_D/2 + 0.35
py = W/2 - WALL - POST_D/2 + 0.35
posts = [cyl(POST_D, H_BASE - FLOOR - 0.5, [sx*px, sy*py, (H_BASE - FLOOR - 0.5)/2 + FLOOR - 0.3])
         for sx in (-1, 1) for sy in (-1, 1)]

# Lug tali pendek dengan ujung membulat (nyaman & tidak mengganjal tulang pergelangan)
lugs = []
yc = STRAP_W/2 + LUG_T/2
for sx in (-1, 1):
    for sy in (-1, 1):
        lug_x = sx*(L/2 + LUG_L/2 - 1.2)
        lugs.append(bx(LUG_L + 1.5, LUG_T, LUG_H, lug_x, sy*yc, LUG_H/2 + 0.8))
        # Pembulatan ujung luar lug
        lugs.append(cyl(LUG_H, LUG_T, [sx*(L/2 + LUG_L - 0.6), sy*yc, LUG_H/2 + 0.8], axis='y'))

# Bezel kontak lembut MAX30102 tepat di tengah alas (memastikan kontak optik stabil tanpa mengetatkan tali)
pad = loft_rrect(SENSOR_PAD[0] - 1.2, SENSOR_PAD[1] - 1.2, max(1.0, SENSOR_PAD[3] - 0.6), -SENSOR_PAD[2],
                 SENSOR_PAD[0], SENSOR_PAD[1], SENSOR_PAD[3], 0.3)
pad.apply_translation([SENSOR_WIN[2], 0, 0])

base = union([base] + posts + lugs + [pad])

cuts = [cyl(POST_PILOT, H_BASE, [sx*px, sy*py, H_BASE/2 + 2.0]) for sx in (-1, 1) for sy in (-1, 1)]
for sx in (-1, 1):   # lubang pin tali menembus kedua lug
    cuts.append(cyl(PIN_D, STRAP_W + 2*LUG_T + 4, [sx*(L/2 + LUG_L - 0.6), 0, LUG_H/2 + 0.8], axis='y'))
# Lubang jendela MAX30102 tepat di tengah alas menembus pad kontak
cuts.append(bx(SENSOR_WIN[0], SENSOR_WIN[1], FLOOR + SENSOR_PAD[2] + 2.0, SENSOR_WIN[2], 0, (FLOOR - SENSOR_PAD[2])/2))
cuts.append(bx(WALL + 2.5, USB_CUT[0], USB_CUT[1], L/2 - WALL/2, 0, USB_CUT[2]))
base = diff(base, cuts)

# ---- LID (cetak terbalik di slicer agar sisi atas datar menempel bed; tepi atas di-chamfer) ----
lid_flat = rrect(L, W, LID_T - TOP_CHAMFER_Z + 0.1, R)
lid_top  = loft_rrect(L, W, R, LID_T - TOP_CHAMFER_Z,
                      L - 2*TOP_CHAMFER_XY, W - 2*TOP_CHAMFER_XY, max(2.0, R - TOP_CHAMFER_XY), LID_T)
lid = union([lid_flat, lid_top])

# Bibir penahan antena keramik GPS 25x25 mm pada sisi dalam tutup
ant_outer = bx(GPS_ANT_SIZE + 2*GPS_ANT_RIM_T, GPS_ANT_SIZE + 2*GPS_ANT_RIM_T,
               GPS_ANT_RIM_H + 0.5, GPS_ANT_X, GPS_ANT_Y, -GPS_ANT_RIM_H/2 + 0.25)
lid = union([lid, ant_outer])

lcuts = [cyl(LID_HOLE, LID_T + 1, [sx*px, sy*py, LID_T/2]) for sx in (-1, 1) for sy in (-1, 1)]
lcuts.append(cyl(BTN_D, LID_T + 1, [BTN_X, 0, LID_T/2]))
lcuts.append(cyl(LED_D, LID_T + 1, [LED_X, LED_Y, LID_T/2]))
lcuts.append(cyl(GPS_LED_D, LID_T + 1, [GPS_LED_X, GPS_LED_Y, LID_T/2]))
for dx in (-2.5, 2.5):
    for dy in (-2.5, 2.5):
        lcuts.append(cyl(1.6, LID_T + 1, [BUZ_X + dx, BUZ_Y + dy, LID_T/2]))

# Ceruk bagian dalam bibir & tutup untuk antena GPS GY-NEO6M V2
ant_pocket_h = GPS_ANT_RIM_H + GPS_ANT_RECESS + 1.0
ant_pocket_cz = (GPS_ANT_RECESS - GPS_ANT_RIM_H - 1.0) / 2
lcuts.append(bx(GPS_ANT_SIZE, GPS_ANT_SIZE, ant_pocket_h, GPS_ANT_X, GPS_ANT_Y, ant_pocket_cz))
# Celah kabel koaksial IPEX/U.FL antena pada sisi +x bibir penahan
lcuts.append(bx(GPS_ANT_RIM_T + 2.0, 8.0, GPS_ANT_RIM_H + 1.0,
                GPS_ANT_X + GPS_ANT_SIZE/2 + GPS_ANT_RIM_T/2, GPS_ANT_Y, -GPS_ANT_RIM_H/2))
lid = diff(lid, lcuts)

for name, m in (('base', base), ('lid', lid)):
    assert m.is_watertight, name
    m.export(f'gelang_{name}.stl')
    reloaded = trimesh.load(f'gelang_{name}.stl')
    assert reloaded.is_watertight, f'{name} reload'
    print(name, 'bounds(mm):', np.round(m.extents, 1), 'volume cm3:', round(m.volume/1000, 2), 'watertight:', reloaded.is_watertight)
