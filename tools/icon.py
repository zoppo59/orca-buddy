# Zeichnet das App-Symbol: Orca-Finne über Druckschichten
from PIL import Image, ImageDraw
S = 1024; im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
d.rounded_rectangle((24, 24, S - 24, S - 24), 220, fill='#1f6f8b')
fin = [(300, 640)]
def q(a, b, c, n=60): return [((1-t)**2*a[0]+2*(1-t)*t*b[0]+t*t*c[0], (1-t)**2*a[1]+2*(1-t)*t*b[1]+t*t*c[1]) for t in (i/n for i in range(n+1))]
fin = q((270, 640), (400, 250), (690, 190)) + q((690, 190), (600, 420), (740, 640))
d.polygon(fin, fill='#16171a')
d.ellipse((430, 470, 610, 560), fill='#fffdf8')
for y, x0, x1, c in ((664, 190, 834, '#fffdf8'), (740, 230, 794, '#dcebf0'), (816, 280, 744, '#9cc9d8')): d.rounded_rectangle((x0, y, x1, y + 48), 24, fill=c)
im.resize((512, 512), Image.LANCZOS).save('build/icon.png'); im.resize((128, 128), Image.LANCZOS).save('src/ui/icon.png')
