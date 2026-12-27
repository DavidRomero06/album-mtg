# Rehace web/huella-modelo.bin, la proyección que usa el escáner. Solo hace falta si se cambia el tamaño o la forma de la huella.
# Uso: python3 construir/entrenar.py IMAGENES [IDIOMAS]   (requiere numpy, scipy y opencv-python-headless)
# IMAGENES: carpeta con las imágenes «small» de Scryfall. IDIOMAS (opcional): carpeta con pares X.en.jpg y X.es.jpg de la misma carta.
# Al cambiar el modelo, construir/huellas.mjs vuelve a calcular todas las huellas y los dispositivos descargan el índice nuevo.
import sys, glob, hashlib, numpy as np, scipy.linalg as sl, cv2
from multiprocessing import Pool
cv2.setNumThreads(1)
W, H, S, N = 20, 28, 4, 64  # los mismos que en web/huella.js
yy, xx = np.mgrid[0:H * S, 0:W * S].astype(np.float32)

def enderezar(im, r=None):
    h, w = im.shape[:2]; q = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    if r is not None: q = q + r.normal(0, .013, (4, 2)) * [w, h] + r.normal(0, .009, (1, 2)) * [w, h]  # encuadre imperfecto
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [W * S, 0], [W * S, H * S], [0, H * S]]), np.float32(q))
    return cv2.warpPerspective(im, M, (W * S, H * S), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)

def rasgos(p):
    f = cv2.resize(p, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32).reshape(-1, 3)
    return np.clip((f - f.mean(0)) / (f.std(0) + 8), -3, 3).ravel()

def foto(im, r):  # imita una foto: desenfoque, luz de color, sombra, reflejo y ruido
    p = enderezar(im, r).astype(np.float32)
    if r.random() < .5: p = cv2.GaussianBlur(p, (0, 0), r.uniform(.4, 1.6))
    p = 255 * (p / 255) ** r.uniform(.65, 1.6) * np.exp(r.normal(0, .12, 3)).astype(np.float32); a = r.uniform(0, 6.28)
    p *= (1 + r.uniform(0, .7) * (np.cos(a) * (xx / W / S - .5) + np.sin(a) * (yy / H / S - .5)))[..., None]; p = p * r.uniform(.45, 1.1) + r.uniform(0, 35)
    if r.random() < .45: p += (r.uniform(60, 230) * np.exp(-((xx - r.uniform(0, W * S)) / r.uniform(6, 28)) ** 2 - ((yy - r.uniform(0, H * S)) / r.uniform(6, 28)) ** 2))[..., None]
    return np.clip(p + r.normal(0, r.uniform(0, 8), p.shape), 0, 255).astype(np.uint8)

def limpia(f): return rasgos(enderezar(cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2RGB)))
def diferencia(a): return rasgos(foto(cv2.cvtColor(cv2.imread(a[1]), cv2.COLOR_BGR2RGB), np.random.default_rng(a[2]))) - limpia(a[0])

if __name__ == '__main__':
    todas = sorted(glob.glob(sys.argv[1] + '/*.jpg')); muestra = np.random.default_rng(1).permutation(todas)[:15000]
    pares = [(f, f, i * 2 + c) for i, f in enumerate(muestra) for c in range(2)]
    if len(sys.argv) > 2: pares += [(f, f.replace('.en.jpg', '.es.jpg'), 10 ** 7 + i) for i, f in enumerate(sorted(glob.glob(sys.argv[2] + '/*.en.jpg')))]
    with Pool() as P: B = np.stack(P.map(limpia, todas, chunksize=200)); D = np.stack(P.map(diferencia, pares, chunksize=100))
    # Direcciones en las que las cartas varían mucho entre sí y poco entre fotos de la misma carta (análisis discriminante lineal).
    mu = B.mean(0); dentro = D.T @ D / len(D); n = W * H * 3
    V = sl.eigh(np.cov(B.T), dentro + .02 * np.trace(dentro) / n * np.eye(n), subset_by_index=[n - N, n - 1])[1][:, ::-1]
    e = np.float32(np.abs(V).max() / 32767); b = mu.astype('<f4').tobytes() + e.tobytes() + np.round(V / e).astype('<i2').tobytes()
    open('web/huella-modelo.bin', 'wb').write(hashlib.sha1(b).hexdigest()[:8].encode() + b)
